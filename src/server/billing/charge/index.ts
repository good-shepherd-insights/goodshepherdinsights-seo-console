import {
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  AUTUMN_SEO_DATA_CREDITS_PER_USD,
  creditsForProviderUsd,
} from "@/shared/billing";
import type { CreditFeature } from "@/shared/billing-credit-features";
import type { PaidAction } from "@/shared/prices";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import {
  finalizeHold,
  holdQuote,
  type UsageCreditHold,
} from "@/server/billing/charge/holds";
import {
  addAgentWalletSpend,
  assertAgentWalletCap,
} from "@/server/features/agent-wallets/agentWalletCap";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";
import { settleAfterCalls } from "@/server/lib/dataforseo/request-slots";
import { AppError } from "@/server/lib/errors";
import { captureServerEvent } from "@/server/lib/posthog";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";

/**
 * The one way a feature charges credits. To add a paid action, add its entry
 * to `prices` in src/shared/prices.ts (label, creditFeature, and credits(input)
 * in credits), then wrap the paid work in
 * `charge(customer, prices.yourAction, input, run)`. The quote is held before
 * `run`, with the agent-wallet cap and an x402 payer applied; `run` resolves
 * `{ data, billing? }`, and the charge settles once at the lower of the quote
 * and what was used: `{ costUsd }` (raw provider USD, in credits) or
 * `{ credits }` (the table's price for the units used), or the quote without
 * it. A failed `run` is released, never charged, and nothing around a charge
 * may retry billed work. Work that finishes in a later Workflow step uses
 * `reserve`, keeps the reservation in step state, then calls `settle` or
 * `release` exactly once.
 */

/** What the work used: its raw provider cost, or its price from the table. */
type Spend = { costUsd: number } | { credits: number };

/** What paid work resolves: its result and, when known, what it used. */
type ProviderResult<T> = { data: T; billing?: Spend };

/** A held quote, serializable so a Workflow can settle it in a later step. */
export type Reservation = {
  action: string;
  label: string;
  creditFeature: CreditFeature;
  detail?: string;
  /** The quote: what is held, and the most a settle charges. */
  credits: number;
  /** Monthly first, then top-up; empty when self-hosted or paid by x402. */
  holds: UsageCreditHold[];
  x402: boolean;
};

type ChargeOptions = {
  /** What was checked, shown on the Billing > Usage row. */
  detail?: string;
  /** Attributes the charge to the caller's feature instead of the action's. */
  creditFeature?: CreditFeature;
  /** How long an unsettled hold keeps its credits (reserve only). */
  ttlMs?: number;
};

const toUsd = (credits: number) => credits / AUTUMN_SEO_DATA_CREDITS_PER_USD;

export async function charge<I, T>(
  customer: BillingCustomerContext,
  action: PaidAction<I>,
  input: I,
  run: () => Promise<ProviderResult<T>>,
  options: Omit<ChargeOptions, "ttlMs"> = {},
): Promise<T> {
  const reservation = await reserve(customer, action, input, options);
  let credits: number | null = null;
  const work = run().then(
    async (result) => {
      // Before the response, so an agent's next call sees its spend.
      credits = await recordSpend(customer, reservation, result.billing);
      return result.data;
    },
    (error: unknown) => {
      logAbsorbedCost(reservation, error);
      throw error;
    },
  );
  // In a request the settle runs after the response (settleAfterCalls).
  return settleAfterCalls(work, () =>
    credits === null
      ? release(customer, reservation)
      : finalize(customer, reservation, credits),
  );
}

/**
 * Holds the action's quote: on monthly credits, then top-up credits for what
 * monthly lacks, else INSUFFICIENT_CREDITS (see holdQuote). Settle or release
 * it once.
 */
export async function reserve<I>(
  customer: BillingCustomerContext,
  action: PaidAction<I>,
  input: I,
  options: ChargeOptions = {},
): Promise<Reservation> {
  const reservation: Reservation = {
    action: action.id,
    label: action.label,
    creditFeature: options.creditFeature ?? action.creditFeature,
    detail: options.detail,
    credits: Math.max(1, action.credits(input)),
    holds: [],
    x402: false,
  };
  if (!(await isHostedServerAuthMode())) return reservation;

  const usd = toUsd(reservation.credits);
  await assertAgentWalletCap(customer, usd);
  const { payer } = customer;
  if (payer && payer.usedUsd + usd > payer.maxUsd) {
    throw new AppError(
      "PLAN_LIMIT_REACHED",
      "This call costs more than one payment covers. Send fewer items.",
    );
  }
  const held: Reservation = payer
    ? { ...reservation, x402: true }
    : {
        ...reservation,
        holds: await holdQuote({
          customer,
          action: action.id,
          credits: reservation.credits,
          ttlMs: options.ttlMs,
          properties: usageRecord(customer, reservation),
        }),
      };
  // The quote counts until settled, so back-to-back charges can't each pass.
  // shortcut: a reservation never settled (isolate death) leaves its quote on
  // the agent wallet, though Autumn's hold expires; expire it if caps strand.
  if (payer) payer.usedUsd += usd;
  await addAgentWalletSpend(customer, usd);
  return held;
}

/** Charges the lower of the quote and what was used. */
export async function settle(
  customer: BillingCustomerContext,
  reservation: Reservation,
  billing?: Spend,
) {
  const credits = await recordSpend(customer, reservation, billing);
  await finalize(customer, reservation, credits);
}

/** Returns the whole hold, charging nothing. */
export async function release(
  customer: BillingCustomerContext,
  reservation: Reservation,
) {
  await countSpend(customer, reservation, 0);
  await finalize(customer, reservation, 0);
}

async function recordSpend(
  customer: BillingCustomerContext,
  reservation: Reservation,
  billing?: Spend,
) {
  const actual = !billing
    ? reservation.credits
    : "credits" in billing
      ? billing.credits
      : creditsForProviderUsd(billing.costUsd);
  // The quote is a cap: an actual above it means a price in prices.ts is
  // stale, and the difference is ours.
  if (actual > reservation.credits) {
    console.error("[billing] estimate undershoot", {
      action: reservation.action,
      quoted: reservation.credits,
      actual,
    });
  }
  const credits = Math.min(actual, reservation.credits);
  await countSpend(customer, reservation, credits);
  return credits;
}

/** Moves the x402 payer and agent wallet from the held quote to `credits`. */
async function countSpend(
  customer: BillingCustomerContext,
  reservation: Reservation,
  credits: number,
) {
  if (reservation.holds.length === 0 && !reservation.x402) return;
  const usd = toUsd(credits - reservation.credits);
  if (reservation.x402 && customer.payer) customer.payer.usedUsd += usd;
  await addAgentWalletSpend(customer, usd);
}

/**
 * Confirms `credits` on the holds, monthly first, and returns the rest, one
 * finalize per hold. Never throws.
 */
async function finalize(
  customer: BillingCustomerContext,
  reservation: Reservation,
  credits: number,
) {
  if (reservation.holds.length === 0) return;
  let left = credits;
  const charged = { monthly: 0, topup: 0 };
  await Promise.all(
    reservation.holds.map(async (hold) => {
      const part = Math.min(left, hold.credits);
      left -= part;
      const { landed, error } = await finalizeHold(
        hold,
        part,
        usageRecord(customer, reservation),
      );
      if (!landed) {
        console.error("[autumn] finalize failed", {
          organizationId: customer.organizationId,
          lockId: hold.lockId,
          action: reservation.action,
          credits: part,
          error,
        });
        return;
      }
      if (hold.featureId === AUTUMN_SEO_DATA_BALANCE_FEATURE_ID)
        charged.monthly += part;
      else charged.topup += part;
    }),
  );
  const total = charged.monthly + charged.topup;
  if (total <= 0) return;
  await captureServerEvent({
    distinctId: customer.userId,
    event: "usage:credits_consume",
    organizationId: customer.organizationId,
    properties: {
      project_id: customer.projectId,
      action: reservation.action,
      credit_feature: reservation.creditFeature,
      monthly_credits: charged.monthly,
      topup_credits: charged.topup,
      total_credits: total,
      estimated_credits: reservation.credits,
    },
  });
}

/** The usage record's fields; Autumn adds the lockId to each event. */
function usageRecord(
  customer: BillingCustomerContext,
  reservation: Reservation,
) {
  return {
    action: reservation.action,
    label: reservation.label,
    detail: reservation.detail,
    creditFeature: reservation.creditFeature,
    projectId: customer.projectId,
  };
}

/** A failed run is released; a DataForSEO cost it already ran up is ours. */
function logAbsorbedCost(reservation: Reservation, error: unknown) {
  if (
    error instanceof DataforseoChargedTaskError &&
    (reservation.holds.length > 0 || reservation.x402)
  ) {
    console.warn("[billing] provider cost absorbed", {
      action: reservation.action,
      costUsd: error.billing.costUsd,
      path: `/${error.billing.path.join("/")}`,
      invalidField: error.isInvalidField,
    });
  }
}
