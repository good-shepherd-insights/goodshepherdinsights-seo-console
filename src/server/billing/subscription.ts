import { env } from "cloudflare:workers";
import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import {
  AUTUMN_MANAGED_ACCESS_FEATURE_ID,
  AUTUMN_PAID_PLAN_FEATURE_ID,
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
} from "@/shared/billing";
import type { X402Payer } from "@/server/mcp/context";
import { autumn } from "@/server/billing/autumn";
import { AppError } from "@/server/lib/errors";

export type BillingCustomerContext = Pick<
  EnsuredUserContext,
  "organizationId" | "userEmail" | "userId"
> & {
  projectId?: string;
  /** An agent wallet's spending cap applies (ToolAuthContext). */
  agentWalletId?: string;
  /** Paid by x402, not the org's credits (ToolAuthContext). */
  payer?: X402Payer;
};

// Existence is monotonic and the Autumn customer id is always the org id we
// pass, so once we've confirmed a customer exists we can skip the round trip
// and reuse the org id. Callers only need `.id` (they read balances via
// `check`), and a degraded Autumn API otherwise added seconds to every hot-path
// request that ensured the customer (incident 2026-07-06). Long TTL is safe:
// we only ever cache confirmed existence, never absence.
const CUSTOMER_ENSURED_TTL_SECONDS = 24 * 60 * 60;
const customerEnsuredKey = (organizationId: string) =>
  `autumn:customer-ensured:${organizationId}`;

export async function getOrCreateOrganizationCustomer(
  context: BillingCustomerContext,
): Promise<{ id: string }> {
  const cacheKey = customerEnsuredKey(context.organizationId);
  try {
    if (await env.KV.get(cacheKey)) {
      return { id: context.organizationId };
    }
  } catch (error) {
    console.warn("billing.customer-cache-read failed:", error);
  }

  const customer = await autumn.customers.getOrCreate({
    customerId: context.organizationId,
    email: context.userEmail,
  });

  if (!customer.id) {
    throw new AppError("INTERNAL_ERROR", "Failed to resolve billing customer");
  }

  try {
    await env.KV.put(cacheKey, "1", {
      expirationTtl: CUSTOMER_ENSURED_TTL_SECONDS,
    });
  } catch (error) {
    console.warn("billing.customer-cache-write failed:", error);
  }

  return { id: customer.id };
}

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Whether the organization pays for a plan. Features don't ask this: Starter
 *  opens all of them (see customerHasFeatureAccess). */
export function customerHasPaidPlan(
  customerId: string,
  opts: { retryDenied?: boolean } = {},
) {
  return customerHasFlag(customerId, AUTUMN_PAID_PLAN_FEATURE_ID, opts);
}

/** Whether the organization's plan, Starter included, opens the features. */
export function customerHasFeatureAccess(
  customerId: string,
  opts: { retryDenied?: boolean } = {},
) {
  return customerHasFlag(customerId, AUTUMN_MANAGED_ACCESS_FEATURE_ID, opts);
}

async function customerHasFlag(
  customerId: string,
  featureId: string,
  opts: { retryDenied?: boolean },
) {
  // The Autumn customer is created lazily, on an org's first billed action,
  // so an org that only set up a rank tracker has none yet. No customer has
  // no plan: answering "free" lets the scheduler mark the tracker
  // plan_required instead of retrying the error every tick.
  let result;
  try {
    result = await autumn.check({
      customerId,
      featureId,
    });
  } catch (error) {
    if (errorBodyIncludes(error, "customer_not_found")) return false;
    throw error;
  }
  if (result.allowed || !opts.retryDenied) return result.allowed;

  // Autumn sometimes returns degraded entitlement data in a successful
  // response (see the balance retry in getUsageCreditsRemaining). Where a
  // false negative does lasting damage — the scheduler would advance a paying
  // org's schedule and flag "plan_required" — callers opt into one re-check.
  // Interactive deny paths skip it to stay fast for genuinely free users.
  await sleep(300);
  const retry = await autumn.check({
    customerId,
    featureId,
  });
  return retry.allowed;
}

/**
 * The plan that grants the organization's paid entitlement. Null on the free
 * plan, for paid access granted by hand, and for an organization with no
 * Autumn customer yet (see customerHasPaidPlan).
 */
export async function getPaidPlanId(customerId: string) {
  let customer;
  try {
    customer = await autumn.customers.get({ customerId });
  } catch (error) {
    if (errorBodyIncludes(error, "customer_not_found")) return null;
    throw error;
  }
  // The SDK fails open on Autumn 5xx and network errors with an empty
  // customer that has no id. Reading it as "no plan" would tell a paying
  // customer they are on a smaller plan, so surface the outage instead.
  if (!customer.id) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "Autumn returned no billing customer",
    );
  }
  return customer.flags[AUTUMN_PAID_PLAN_FEATURE_ID]?.planId ?? null;
}

// Remaining shared usage credits — the monthly `usage_credits` balance plus the
// rolled-over `topup_credits` balance. Both DataForSEO and LLM spend draw from
// these (the `seo_data_usage` and `llm_usage` features both map into them).
// `topupRemaining` is what can be spent now: 0 while the organization's
// monthly auto-reload budget (Autumn's usage limit on the top-up balance) is
// spent, which `topupBudgetReached` reports.
export async function getUsageCreditsRemaining(customerId: string): Promise<{
  monthlyRemaining: number;
  topupRemaining: number;
  topupBudgetReached: boolean;
}> {
  const [monthlyCheck, topupCheck] = await Promise.all([
    autumn.check({ customerId, featureId: AUTUMN_SEO_DATA_BALANCE_FEATURE_ID }),
    autumn.check({
      customerId,
      featureId: AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
    }),
  ]);

  // Autumn sometimes returns a successful response with no monthly balance
  // for a customer that holds the feature. Retry that read once because the
  // SDK's retry policy only covers failed HTTP requests.
  let monthlyBalance = monthlyCheck.balance;
  if (!monthlyBalance) {
    await sleep(300);
    const retry = await autumn.check({
      customerId,
      featureId: AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
    });
    monthlyBalance = retry.balance;
  }

  // Every hosted org holds the monthly feature (the free plan is the Autumn
  // default, attached at customer creation), so a check with no balance data
  // is a broken read, not an empty wallet. Throwing keeps it out of the
  // credit math — coercing it to 0 once locked a paying customer with ~9k
  // credits out of chat (2026-07-20). The topup balance genuinely doesn't
  // exist until a first top-up, so 0 is the honest reading there.
  if (!monthlyBalance) {
    // INTERNAL_ERROR, not UPSTREAM_UNAVAILABLE: this must stay reportable.
    throw new AppError(
      "INTERNAL_ERROR",
      `Autumn check returned no ${AUTUMN_SEO_DATA_BALANCE_FEATURE_ID} balance for customer ${customerId}`,
    );
  }

  // A missing optional top-up denies access; allowed with no balance is the
  // SDK's fail-open response, so the total is unknown rather than base-only.
  if (topupCheck.allowed && !topupCheck.balance) {
    throw new AppError(
      "INTERNAL_ERROR",
      `Autumn check returned no ${AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID} balance for customer ${customerId}`,
    );
  }

  // A positive balance that refuses one credit is the budget: the usage
  // limit is the only control on this balance that refuses with credits left.
  const topupBudgetReached =
    !topupCheck.allowed && (topupCheck.balance?.remaining ?? 0) > 0;
  return {
    monthlyRemaining: monthlyBalance.remaining,
    topupRemaining: topupBudgetReached
      ? 0
      : (topupCheck.balance?.remaining ?? 0),
    topupBudgetReached,
  };
}

// The SDK throws 4xx responses with the raw response body attached. Autumn
// answers an unknown customer with 404 `customer_not_found`, a reused lockId
// with 409 `lock_already_exists`, and a finalize for a lock it no longer
// holds with a 400 whose message starts "Lock not found" (the code is the
// generic invalid_request).
export function errorBodyIncludes(error: unknown, text: string) {
  return (
    error instanceof Error &&
    "body" in error &&
    typeof error.body === "string" &&
    error.body.includes(text)
  );
}
