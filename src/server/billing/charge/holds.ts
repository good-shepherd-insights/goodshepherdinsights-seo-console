import {
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
} from "@/shared/billing";
import { autumn, AUTUMN_TRACK_RETRY_OPTIONS } from "@/server/billing/autumn";
import {
  errorBodyIncludes,
  getOrCreateOrganizationCustomer,
  sleep,
  type BillingCustomerContext,
} from "@/server/billing/subscription";
import { sendCreditsExhaustedEvent } from "@/server/email/onboarding-drip";
import { runAfterResponse } from "@/server/lib/background";
import { AppError } from "@/server/lib/errors";
import { captureServerEvent } from "@/server/lib/posthog";

// Autumn credit holds behind charge(): where a quote is held, and how a hold
// is confirmed or released. Only charge/index.ts uses this file.

// A hold outlives the work it covers; an orphaned hold (isolate death between
// hold and finalize) releases at this TTL with no deduction.
const HOLD_TTL_MS = 30 * 60_000;

export type UsageCreditHold = {
  lockId: string;
  featureId:
    | typeof AUTUMN_SEO_DATA_BALANCE_FEATURE_ID
    | typeof AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID;
  credits: number;
};

/**
 * Atomically holds `credits` on one balance. Autumn refuses the hold
 * (allowed: false) when the balance is short, so concurrent charges cannot
 * all pass on the same reading.
 *
 * The SDK fails open on a failed request (timeout, 5xx) with `allowed: true,
 * balance: null`, including one Autumn actually processed; that is a broken
 * read, so retry it once and then fail closed. The retry reuses the lockId: a
 * 409 `lock_already_exists` means the first hold landed (a refusal creates no
 * lock). The SDK's own 5xx retry is off (AUTUMN_TRACK_RETRY_OPTIONS): it
 * would replay a lock Autumn already took and throw that 409 where nothing
 * catches it.
 */
async function holdCredits(
  customerId: string,
  featureId: UsageCreditHold["featureId"],
  credits: number,
  properties: Record<string, unknown>,
  ttlMs: number,
) {
  const hold: UsageCreditHold = {
    lockId: `charge_${customerId}_${crypto.randomUUID()}`,
    featureId,
    credits,
  };
  const attempt = () =>
    autumn.check(
      {
        customerId,
        featureId,
        requiredBalance: credits,
        sendEvent: true,
        // Billing > Usage joins a hold's event to its finalize on lockId.
        properties: { ...properties, lockId: hold.lockId },
        lock: {
          lockId: hold.lockId,
          enabled: true,
          expiresAt: Date.now() + ttlMs,
        },
      },
      AUTUMN_TRACK_RETRY_OPTIONS,
    );

  let result = await attempt();
  if (result.allowed && !result.balance) {
    await sleep(300);
    try {
      result = await attempt();
    } catch (error) {
      if (!errorBodyIncludes(error, "lock_already_exists")) throw error;
      return { hold, allowed: true, remaining: 0 };
    }
  }
  if (result.allowed && !result.balance) {
    // INTERNAL_ERROR, not UPSTREAM_UNAVAILABLE: this must stay reportable.
    throw new AppError(
      "INTERNAL_ERROR",
      `Autumn check returned no ${featureId} balance for customer ${customerId}`,
    );
  }
  return {
    hold,
    allowed: result.allowed,
    remaining: Math.max(0, result.balance?.remaining ?? 0),
  };
}

/**
 * Holds `credits` on monthly `usage_credits`, else what monthly has and the
 * rest on `topup_credits`. Refused, it releases any partial hold, sends the
 * refusal event and the credits-exhausted email, and throws
 * INSUFFICIENT_CREDITS. A top-up balance that covers its part and still
 * refuses is the monthly auto-reload budget (Autumn's usage limit), so the
 * error says so and no email goes: the credits are there, only held back.
 */
export async function holdQuote(args: {
  customer: BillingCustomerContext;
  action: string;
  credits: number;
  ttlMs?: number;
  properties: Record<string, unknown>;
}): Promise<UsageCreditHold[]> {
  const { customer, credits, properties, ttlMs = HOLD_TTL_MS } = args;
  const { id } = await getOrCreateOrganizationCustomer(customer);
  const hold = (featureId: UsageCreditHold["featureId"], amount: number) =>
    holdCredits(id, featureId, amount, properties, ttlMs);

  const holds: UsageCreditHold[] = [];
  let monthlyRemaining = 0;
  let topupRemaining = 0;
  let topupNeed = credits;
  try {
    const monthly = await hold(AUTUMN_SEO_DATA_BALANCE_FEATURE_ID, credits);
    if (monthly.allowed) return [monthly.hold];
    monthlyRemaining = monthly.remaining;
    if (monthlyRemaining > 0) {
      const part = await hold(
        AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
        monthlyRemaining,
      );
      // A refusal here means the balance moved since the read.
      if (part.allowed) holds.push(part.hold);
    }
    topupNeed = credits - (holds[0]?.credits ?? 0);
    const topup = await hold(
      AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
      topupNeed,
    );
    if (topup.allowed) return [...holds, topup.hold];
    topupRemaining = topup.remaining;
  } catch (error) {
    await releaseHolds(holds, properties);
    throw error;
  }
  await releaseHolds(holds, properties);

  // The budget's headroom is not in the response, so it is not retried smaller.
  const budgetReached = topupRemaining >= topupNeed;
  await runAfterResponse(
    captureServerEvent({
      distinctId: customer.userId,
      event: "usage:credits_gate_refused",
      organizationId: customer.organizationId,
      properties: {
        project_id: customer.projectId,
        reason: budgetReached
          ? "monthly_budget_reached"
          : "estimate_exceeds_balance",
        action: args.action,
        credit_feature: properties.creditFeature,
        estimated_credits: credits,
        monthly_remaining: monthlyRemaining,
        topup_remaining: topupRemaining,
      },
    }),
  );
  // Most users are refused while they still have a few credits left, so this,
  // not a zero-balance gate, is where most of them run out.
  if (!budgetReached) await sendCreditsExhaustedEvent(customer);
  throw new AppError(
    "INSUFFICIENT_CREDITS",
    budgetReached
      ? "The organization has hit its monthly auto-reload budget, so its top-up credits are paused until the owner raises it or the billing cycle resets."
      : undefined,
  );
}

async function releaseHolds(
  holds: UsageCreditHold[],
  properties: Record<string, unknown>,
) {
  await Promise.all(holds.map((hold) => finalizeHold(hold, 0, properties)));
}

/**
 * Confirms `credits` against a hold (Autumn deducts that and returns the
 * rest), or releases it when `credits` is 0. Retries once. `landed: false`
 * means the deduction may be lost; the hold then expires at its TTL.
 */
export async function finalizeHold(
  hold: UsageCreditHold,
  credits: number,
  properties: Record<string, unknown>,
): Promise<{ landed: boolean; error?: unknown }> {
  // No SDK-level 5xx retry (AUTUMN_TRACK_RETRY_OPTIONS): this loop owns the
  // retry, so a "Lock not found" can only be seen on our second attempt.
  const finalize = () =>
    autumn.balances.finalize(
      {
        lockId: hold.lockId,
        ...(credits > 0
          ? { action: "confirm", overrideValue: credits }
          : { action: "release" }),
        properties: { ...properties, lockId: hold.lockId },
      },
      AUTUMN_TRACK_RETRY_OPTIONS,
    );

  let lastError: unknown;
  for (const attempt of [1, 2]) {
    if (attempt === 2) await sleep(250);
    try {
      if ((await finalize()).success) return { landed: true };
    } catch (error) {
      lastError = error;
      if (errorBodyIncludes(error, "Lock not found")) {
        // On the retry this means the first attempt landed; on the first
        // attempt the hold has already expired and the deduction is lost.
        return attempt === 2 ? { landed: true } : { landed: false, error };
      }
    }
  }
  return { landed: false, error: lastError };
}
