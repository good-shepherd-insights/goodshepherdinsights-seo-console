import {
  BASE_PLAN_OFFER,
  type PlanOffer,
} from "@/client/features/billing/plan-offers";
import type { CheckoutPlanId } from "@/shared/billing";

type AnnualPlan = { planId: CheckoutPlanId; priceUsd: number };

// The one Plan the subscribe page sells; "Get started" links highlight it
// with ?plan=. No annual price is set, so the yearly switch stays hidden.
export const TIERS = {
  base: {
    offer: BASE_PLAN_OFFER,
    annual: null as AnnualPlan | null,
    description:
      "Grow search traffic for 1–2 websites, with your whole team and fresh credits every month.",
  },
} satisfies Record<
  string,
  { offer: PlanOffer; annual: AnnualPlan | null; description: string }
>;

/** What the Plan includes, said as what it does for the customer. */
export const PLAN_FEATURES = [
  "Find the keywords worth ranking for, and see who links to your competitors",
  "Track your rankings and fix what's holding your site back with site audits",
  "See how ChatGPT and Google's AI answers mention your brand",
  "Unlimited teammates and projects (Free is 1 user and 1 project)",
  "5% to 12% off every credit pack you buy",
  "Use it all from ChatGPT, Claude, and Cursor, plus free Search Console data",
];
export type Tier = keyof typeof TIERS;

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && Object.hasOwn(TIERS, value);
}
