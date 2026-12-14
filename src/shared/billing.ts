import { z } from "zod";

export const BILLING_ROUTE = "/billing";
export const SUBSCRIBE_ROUTE = "/subscribe";

// Billing page tabs. Here rather than in BillingTabs.tsx because the route's
// validateSearch reads them, and route options aren't code-split: importing
// the component would pull its chart into the entry chunk.
export const BILLING_TABS = [
  { value: "usage", label: "Usage" },
  { value: "invoices", label: "Invoices" },
] as const;
export type BillingTab = (typeof BILLING_TABS)[number]["value"];

export type PlanStatus = "free" | "paid";

export const AUTUMN_PAID_PLAN_ID = "base-plan";
/** The one Plan the app sells through checkout. */
export const CHECKOUT_PLAN_IDS = [AUTUMN_PAID_PLAN_ID] as const;
export type CheckoutPlanId = (typeof CHECKOUT_PLAN_IDS)[number];
// The Plan changes through the app's plan page; hand-granted plans change
// through support.
export function isMonthlyPlan(planId: string | null) {
  return planId === AUTUMN_PAID_PLAN_ID;
}

export const AUTUMN_SEO_DATA_TOP_UP_PLAN_ID = "credit-top-up";
// The same credits, at the Plan's pack discounts (PLAN_TOP_UP_DISCOUNTS).
export const AUTUMN_PLAN_TOP_UP_PLAN_ID = "credit-top-up-plan";
export const TOP_UP_PLAN_IDS: readonly string[] = [
  AUTUMN_SEO_DATA_TOP_UP_PLAN_ID,
  AUTUMN_PLAN_TOP_UP_PLAN_ID,
];
// SAM, sold to Free and Plan users: its own monthly SAM credits.
export const AUTUMN_SAM_ADDON_PLAN_ID = "sam-addon";
// New accounts: $1 once for $4 of credits on top of Free's $1, $5 in all.
export const AUTUMN_STARTER_OFFER_PLAN_ID = "starter-offer";
export const FREE_PLAN_LIMITS = { users: 1, projects: 1 } as const;
export const AUTUMN_PAID_PLAN_FEATURE_ID = "paid_plan";
// Granted by both the free plan (now the Autumn Default, so every non-paid
// user gets it) and the paid plans. It opens every feature.
export const AUTUMN_MANAGED_ACCESS_FEATURE_ID = "managed_service_access";
// The shared usage-credit pool. Both DataForSEO and agent-LLM spend deduct
// from these (monthly usage_credits first, then rolled-over topup_credits).
export const AUTUMN_SEO_DATA_BALANCE_FEATURE_ID = "usage_credits";
export const AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID = "topup_credits";
// SAM's own AI credit system, priced per model by Autumn (trackTokens).
export const AUTUMN_SAM_CREDITS_FEATURE_ID = "sam_ai_credits";
export const AUTUMN_SEO_DATA_CREDITS_PER_USD = 1000;
const SEO_DATA_COST_MARKUP = 3.5;
export const LOW_CREDITS_THRESHOLD_USD = 0.25;

export const TOP_UP_MIN_USD = 5;
export const TOP_UP_MAX_USD = 5000;
// What a pack saves on the Plan; Free pays face value. Autumn charges the
// price: these mirror the volume tiers on its credit-top-up-plan plan, so
// change both together. Credits sell at cost x SEO_DATA_COST_MARKUP.
const PLAN_TOP_UP_DISCOUNTS = [
  { minUsd: 1000, percent: 12 },
  { minUsd: 500, percent: 10 },
  { minUsd: 100, percent: 8 },
  { minUsd: 0, percent: 5 },
] as const;
/** "5% to 12%": what the Plan's packs save, smallest to largest. */
export const PLAN_TOP_UP_DISCOUNT_RANGE = `${PLAN_TOP_UP_DISCOUNTS.at(-1)?.percent}% to ${PLAN_TOP_UP_DISCOUNTS[0].percent}%`;

export function topUpPrice(creditsUsd: number, onPlan: boolean) {
  const percentOff = onPlan
    ? (PLAN_TOP_UP_DISCOUNTS.find((tier) => creditsUsd >= tier.minUsd)
        ?.percent ?? 0)
    : 0;
  return { percentOff, priceUsd: (creditsUsd * (100 - percentOff)) / 100 };
}

export function topUpPlanId(onPlan: boolean) {
  return onPlan ? AUTUMN_PLAN_TOP_UP_PLAN_ID : AUTUMN_SEO_DATA_TOP_UP_PLAN_ID;
}

// Auto-reload: Autumn buys top-up credits with the saved card whenever the
// top-up balance is at or below the threshold, and a monthly budget caps
// what the organization spends on top-up credits per billing cycle. The
// threshold is fixed: it only needs to cover the largest single hold, and a
// user-set one that reached the reload amount would make every reload
// trigger the next.
export const AUTO_RELOAD_MIN_USD = 10;
export const AUTO_RELOAD_MAX_USD = 99;
export const AUTO_RELOAD_THRESHOLD_USD = 5;
// Reloads are charged off-session, without Stripe Checkout's confirmation,
// and only happen as top-up credits are spent, so the budget bounds what a
// card can be charged in a cycle; raise on request.
export const AUTO_RELOAD_MAX_MONTHLY_USD = 1000;
export const AUTO_RELOAD_DEFAULTS = {
  amountUsd: 20,
  monthlyLimitUsd: 100,
} as const;
// Autumn refuses the hold that would take the cycle's spend past the budget
// while the balance still shows credits, so the spend rarely lands on the
// limit itself: the budget is as good as spent once less than the largest
// single hold (the threshold) is left of it, and the pages say so then.
export function isAutoReloadBudgetSpent(
  spentUsd: number,
  monthlyLimitUsd: number,
) {
  return monthlyLimitUsd - spentUsd < AUTO_RELOAD_THRESHOLD_USD;
}
// Autumn's reasons a reload did not go through that the customer can act on:
// the card, not our setup. Everything else is ours to look at.
export const AUTO_RELOAD_CARD_FAILURE_REASONS: ReadonlySet<string> = new Set([
  "charge_failed",
  "suspended_after_failures",
  "missing_payment_method",
  "payment_method_not_supported",
  "payment_method_delayed",
]);

export const autoReloadSettingsSchema = z
  .object({
    amountUsd: z
      .number()
      .int()
      .min(AUTO_RELOAD_MIN_USD)
      .max(AUTO_RELOAD_MAX_USD),
    /** The most the organization spends on top-up credits per billing
     *  cycle, in USD. Every top-up credit counts, not only reloaded ones. */
    monthlyLimitUsd: z
      .number()
      .int()
      .min(AUTO_RELOAD_MIN_USD)
      .max(AUTO_RELOAD_MAX_MONTHLY_USD),
  })
  .refine((settings) => settings.monthlyLimitUsd >= settings.amountUsd, {
    message: "The monthly budget must be at least the reload amount.",
    path: ["monthlyLimitUsd"],
  });
export type AutoReloadSettings = z.infer<typeof autoReloadSettingsSchema>;

// Passed through to Stripe's checkout.sessions.create so checkout collects the
// legal business name, tax ID (EU VAT etc.), and full billing address — makes
// invoices valid for business customers. Display only, no Stripe Tax. Stripe
// requires customer_update.name "auto" to collect tax IDs for an existing customer.
export const AUTUMN_CHECKOUT_SESSION_PARAMS = {
  tax_id_collection: { enabled: true },
  billing_address_collection: "required",
  customer_update: { name: "auto", address: "auto" },
} as const;

function roundUsdForBilling(value: number) {
  return Math.round(value * 100000) / 100000;
}

export function autumnSeoDataCreditsToUsd(credits: number) {
  return credits / AUTUMN_SEO_DATA_CREDITS_PER_USD;
}

/**
 * Convert a raw DataForSEO USD cost into the USD amount a hosted customer is
 * actually billed, applying the platform markup. Use this when displaying
 * cost estimates so the number matches what the user will be charged.
 *
 * Self-hosted deployments pay DataForSEO directly at the raw rate and should
 * show the raw number — gate at the call site with `isHostedClientAuthMode`.
 */
export function applyBillingMarkupUsd(rawUsd: number): number {
  return roundUsdForBilling(rawUsd * SEO_DATA_COST_MARKUP);
}

/**
 * Credits charged for one raw provider (DataForSEO) USD cost: marked-up,
 * rounded, then ceiled per call. This is the single charging formula, so a
 * pre-call estimate and the post-call deduction cannot drift apart.
 */
export function creditsForProviderUsd(rawUsd: number): number {
  return Math.ceil(
    applyBillingMarkupUsd(rawUsd) * AUTUMN_SEO_DATA_CREDITS_PER_USD,
  );
}
