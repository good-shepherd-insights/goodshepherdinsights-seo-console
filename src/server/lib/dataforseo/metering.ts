import type { CreditFeature } from "@/shared/billing-credit-features";
import {
  applyBillingMarkupUsd,
  AUTUMN_SEO_DATA_CREDITS_PER_USD,
  creditsForProviderUsd,
} from "@/shared/billing";
import { AgentWalletRepository } from "@/server/features/agent-wallets/AgentWalletRepository";
import {
  getOrCreateOrganizationCustomer,
  reserveUsageCredits,
  settleUsageCredits,
} from "@/server/billing/subscription";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { X402Payer } from "@/server/mcp/context";
import {
  DataforseoChargedTaskError,
  type DataforseoApiCallCost,
  type DataforseoApiResponse,
  invalidFieldName,
} from "@/server/lib/dataforseo/envelope";
import {
  inDataforseoSlot,
  settleAfterCalls,
} from "@/server/lib/dataforseo/request-slots";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { AppError } from "@/server/lib/errors";

// The billing seam of the DataForSEO client (client.ts): every charge is
// reserved, made and settled here, and each paid result is kept as history.

/**
 * Wraps a section fetcher with billing metering. Each entry on the client is
 * `meter(customer, fetchX, dataforseoPricing.section.x, defaultFeature)`,
 * which returns a function with the fetcher's own input type and resolves to
 * its unwrapped `.data`.
 *
 * `estimateRawUsd` is required: it is the upper bound reserved before the
 * call, so an entry cannot be added without a price (see pricing.ts).
 *
 * `defaultFeature` goes on the hold: Autumn keeps the hold and its settle as
 * separate events, so a feature set only at settle reads as "Other". Callers
 * can override it with `creditFeature` in the input (fetchers ignore it).
 */
export function meter<I, T>(
  customer: BillingCustomerContext,
  fetcher: (input: I) => Promise<DataforseoApiResponse<T>>,
  estimateRawUsd: (input: I) => number,
  defaultFeature: CreditFeature,
  /** Keeps the result in its history table (features/history). */
  keep?: (projectId: string, input: I, data: T) => Promise<void>,
): (input: I & { creditFeature?: CreditFeature }) => Promise<T> {
  return async (input) => {
    const data = await meterDataforseoCall(
      customer,
      () => fetcher(input),
      creditsForProviderUsd(estimateRawUsd(input)),
      input.creditFeature ?? defaultFeature,
    );
    // The result is paid for: a failed history write must not fail it.
    if (keep && customer.projectId)
      await keep(customer.projectId, input, data).catch((error: unknown) => {
        console.error("history.write failed:", error);
      });
    return data;
  };
}

/**
 * The one seam every DataForSEO charge passes through (hosted mode only).
 * Order: reserve the estimate on the org's credits -> provider calls -> settle
 * the hold on their real cost. The hold is atomic in Autumn, so concurrent
 * calls cannot all pass on one stale balance reading. In a request the
 * results return before the settle, which runs after the response
 * (settleAfterCalls): the hold already covers the calls, and the settle never
 * throws, so the customer needn't wait on Autumn.
 *
 * A batch of calls shares one hold and one settle per credit pool it draws
 * on, with each call placed and refused as its own hold would be (see
 * reserveUsageCredits): holding and settling per call sent up to 40 Autumn
 * requests per rank check batch, and enough of them hit the SDK's timeout to
 * drop charges.
 */
export async function meterDataforseoCalls<T>(
  customer: BillingCustomerContext,
  executes: Array<() => Promise<DataforseoApiResponse<T>>>,
  callCredits: number[],
  creditFeature: CreditFeature,
): Promise<PromiseSettledResult<T>[]> {
  if (executes.length === 0) return [];
  const isHostedMode = await isHostedServerAuthMode();

  if (!isHostedMode) {
    return Promise.allSettled(
      executes.map(async (execute) => (await execute()).data),
    );
  }

  if (customer.agentWalletId) {
    const wallet = await AgentWalletRepository.getById(customer.agentWalletId);
    const estimateUsd =
      callCredits.reduce((sum, credits) => sum + credits, 0) /
      AUTUMN_SEO_DATA_CREDITS_PER_USD;
    // shortcut: concurrent calls each read the same total and can pass the cap
    // by one batch; make it an atomic conditional update if caps get large.
    // The cap covers these per-call lookups only: research tools, audits and
    // rank tracking bill the org's credits without it (Settings says so).
    if (
      wallet?.spendCapUsd != null &&
      wallet.spentUsd + estimateUsd > wallet.spendCapUsd
    ) {
      throw new AppError(
        "PLAN_LIMIT_REACHED",
        "This agent wallet has reached the spending cap set in Settings.",
      );
    }
  }
  if (customer.payer) {
    return meterPaidCalls(customer, customer.payer, executes, callCredits);
  }

  const billingCustomer = await getOrCreateOrganizationCustomer(customer);
  const { holds, refusedCalls } = await reserveUsageCredits({
    customer,
    customerId: billingCustomer.id,
    callCredits,
    creditFeature,
  });

  const billed: Array<DataforseoApiCallCost | null> = executes.map(() => null);
  return settleAfterCalls(
    Promise.allSettled(
      executes.map(async (execute, index) => {
        if (refusedCalls.includes(index)) {
          throw new AppError("INSUFFICIENT_CREDITS");
        }
        try {
          const result = await execute();
          billed[index] = result.billing;
          // Before the response, so the agent's next call sees it.
          await recordAgentSpend(customer, [result.billing]);
          return result.data;
        } catch (error) {
          // Transport / auth / upstream failure: nothing was billed.
          if (!(error instanceof DataforseoChargedTaskError)) throw error;
          // A malformed request (DataForSEO "Invalid Field: ...") that
          // DataForSEO did not bill returns no value to the customer, so don't
          // charge — surface it as a non-reportable VALIDATION_ERROR. If
          // DataForSEO still billed us (costUsd > 0), charge that cost so the
          // spend stays metered and visible instead of silently eaten.
          if (error.isInvalidField && error.billing.costUsd <= 0) {
            // Non-reportable, so this is the only record. The field name, not
            // the message, which quotes the value that was sent.
            console.warn("dataforseo.invalid-field", {
              event: "dataforseo.invalid-field",
              path: `/${error.billing.path.join("/")}`,
              field: invalidFieldName(error.message),
            });
            throw new AppError("VALIDATION_ERROR", error.message);
          }
          billed[index] = error.billing;
          await recordAgentSpend(customer, [error.billing]);
          throw error;
        }
      }),
    ),
    // Both holds of a split batch at once, so two finalizes that each retry
    // after a timeout still fit the time a Worker gets after its response.
    async () => {
      await Promise.all(
        holds.map((hold) =>
          settleUsageCredits({
            customer,
            hold,
            creditFeature,
            costs: hold.callIndexes
              .map((index) => billed[index])
              .filter((cost) => cost !== null),
          }),
        ),
      );
    },
  );
}

/**
 * A call paid by x402 (see server/x402): Autumn is skipped, and each lookup's
 * retail cost is added to what the payment will settle. A lookup whose
 * estimate would take the total past what the payer signed for is refused.
 */
async function meterPaidCalls<T>(
  customer: BillingCustomerContext,
  payer: X402Payer,
  executes: Array<() => Promise<DataforseoApiResponse<T>>>,
  callCredits: number[],
): Promise<PromiseSettledResult<T>[]> {
  const billed: DataforseoApiCallCost[] = [];
  const results = await Promise.allSettled(
    executes.map(async (execute, index) => {
      const estimateUsd =
        (callCredits[index] ?? 0) / AUTUMN_SEO_DATA_CREDITS_PER_USD;
      if (payer.usedUsd + estimateUsd > payer.maxUsd) {
        throw new AppError(
          "PLAN_LIMIT_REACHED",
          "This call costs more than one payment covers. Send fewer items.",
        );
      }
      // Held until the real cost is known, like an Autumn hold.
      payer.usedUsd += estimateUsd;
      let cost: DataforseoApiCallCost | null = null;
      try {
        const result = await execute();
        cost = result.billing;
        return result.data;
      } catch (error) {
        if (error instanceof DataforseoChargedTaskError) cost = error.billing;
        throw error;
      } finally {
        payer.usedUsd -= estimateUsd;
        if (cost) {
          payer.usedUsd += applyBillingMarkupUsd(cost.costUsd);
          billed.push(cost);
        }
      }
    }),
  );
  await recordAgentSpend(customer, billed);
  return results;
}

/** Counts paid lookups toward the agent wallet's spending cap. */
async function recordAgentSpend(
  customer: BillingCustomerContext,
  costs: DataforseoApiCallCost[],
) {
  if (!customer.agentWalletId || costs.length === 0) return;
  const usd = costs.reduce(
    (sum, cost) => sum + applyBillingMarkupUsd(cost.costUsd),
    0,
  );
  await AgentWalletRepository.addSpent(customer.agentWalletId, usd).catch(
    (error: unknown) => console.error("agent-wallet.spend failed:", error),
  );
}

async function meterDataforseoCall<T>(
  customer: BillingCustomerContext,
  execute: () => Promise<DataforseoApiResponse<T>>,
  estimatedCredits: number,
  creditFeature: CreditFeature,
): Promise<T> {
  // Cap how many single calls run at once per request (request-slots.ts), so
  // a settle always has a connection. Batches skip the cap: the live ones run
  // only in Workflows, and the batch a request makes posts quick tasks.
  const [result] = await meterDataforseoCalls(
    customer,
    [() => inDataforseoSlot(execute)],
    [estimatedCredits],
    creditFeature,
  );
  if (result.status === "rejected") throw result.reason;
  return result.value;
}
