import { normalizeAuthRedirect } from "@/lib/auth-redirect";
import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { autumn } from "@/server/billing/autumn";
import { customerHasPaidPlan } from "@/server/billing/subscription";
import { AppError } from "@/server/lib/errors";
import {
  AUTUMN_CHECKOUT_SESSION_PARAMS,
  AUTUMN_PAID_PLAN_ID,
  AUTUMN_SAM_ADDON_PLAN_ID,
  AUTUMN_SEO_DATA_CREDITS_PER_USD,
  AUTUMN_STARTER_OFFER_PLAN_ID,
  AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
  BILLING_ROUTE,
  SUBSCRIBE_ROUTE,
  topUpPlanId,
  type CheckoutPlanId,
} from "@/shared/billing";

type BillingCaller = Pick<EnsuredUserContext, "organizationId" | "role">;

// One-time purchases (starting credits, top-ups) run Stripe Checkout in
// payment mode, which keeps the card only when asked. Keeping it lets later
// purchases use the card on file instead of asking for it again.
// Subscription checkouts keep the card already and reject this field.
const ONE_TIME_CHECKOUT_SESSION_PARAMS = {
  ...AUTUMN_CHECKOUT_SESSION_PARAMS,
  payment_intent_data: { setup_future_usage: "off_session" },
} as const;

// The Stripe Checkout options each plan sells with.
const PLAN_CHECKOUT_SESSION_PARAMS: Record<
  CheckoutPlanId,
  Record<string, unknown>
> = {
  [AUTUMN_PAID_PLAN_ID]: AUTUMN_CHECKOUT_SESSION_PARAMS,
};

// redirectMode "always" makes Autumn return a link instead of billing: Stripe
// Checkout, or Autumn's own confirmation page for a customer who already
// subscribes. Nothing is charged until the customer confirms there, which is
// what makes it safe to create these links before the click.
async function createCheckoutUrl(
  caller: BillingCaller,
  params: Omit<
    Parameters<typeof autumn.billing.attach>[0],
    "customerId" | "redirectMode"
  >,
) {
  requireOrgPermission(caller, { billing: ["manage"] });
  const { paymentUrl } = await autumn.billing.attach({
    ...params,
    customerId: caller.organizationId,
    redirectMode: "always",
  });
  if (!paymentUrl) {
    throw new AppError("INTERNAL_ERROR", "Autumn returned no checkout link");
  }
  return paymentUrl;
}

export async function createPlanCheckoutUrl(
  caller: BillingCaller,
  args: { planId: CheckoutPlanId; redirectTo: string; origin: string },
) {
  // A paying organization changes tiers through upgradeOrganizationPlan,
  // whose terms are priced by credits; a checkout here would apply Autumn's
  // default proration.
  if (await customerHasPaidPlan(caller.organizationId)) {
    throw new AppError(
      "VALIDATION_ERROR",
      `${caller.organizationId} already pays for a plan`,
    );
  }

  // /subscribe waits for Autumn to show the new plan, then forwards to
  // redirectTo.
  const successUrl = new URL(SUBSCRIBE_ROUTE, args.origin);
  successUrl.searchParams.set("checkout", "success");
  successUrl.searchParams.set(
    "redirect",
    normalizeAuthRedirect(args.redirectTo),
  );

  return createCheckoutUrl(caller, {
    planId: args.planId,
    successUrl: successUrl.href,
    checkoutSessionParams: PLAN_CHECKOUT_SESSION_PARAMS[args.planId],
  });
}

export async function createTopUpCheckoutUrl(
  caller: BillingCaller,
  args: { amountUsd: number; origin: string },
) {
  // Plan holders buy packs at the Plan's discounts; Free pays face value.
  const onPlan = await customerHasPaidPlan(caller.organizationId);
  return createCheckoutUrl(caller, {
    planId: topUpPlanId(onPlan),
    successUrl: new URL(BILLING_ROUTE, args.origin).href,
    checkoutSessionParams: ONE_TIME_CHECKOUT_SESSION_PARAMS,
    featureQuantities: [
      {
        featureId: AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
        quantity: args.amountUsd * AUTUMN_SEO_DATA_CREDITS_PER_USD,
      },
    ],
  });
}

/**
 * The SAM add-on, for Free and Plan organizations alike. Bought from a card's
 * Analyze with SAM, `returnTo` is that page with the card in `samCard`: both
 * ways back land there, and a purchase adds `samStart` so the card's analysis
 * starts. Without it, Stripe returns to the billing page.
 */
export function createSamAddonCheckoutUrl(
  caller: BillingCaller,
  args: { origin: string; returnTo?: string },
) {
  if (!args.returnTo) {
    return createCheckoutUrl(caller, {
      planId: AUTUMN_SAM_ADDON_PLAN_ID,
      // The billing page reads `bought` and says what SAM adds.
      successUrl: new URL(`${BILLING_ROUTE}?bought=sam`, args.origin).href,
      checkoutSessionParams: AUTUMN_CHECKOUT_SESSION_PARAMS,
    });
  }
  // A relative path on this app only: anything else becomes "/".
  const back = new URL(normalizeAuthRedirect(args.returnTo), args.origin);
  if (back.origin !== new URL(args.origin).origin) {
    throw new AppError("VALIDATION_ERROR", "Invalid return path");
  }
  const success = new URL(back);
  success.searchParams.set("bought", "sam");
  success.searchParams.set("samStart", "1");
  return createCheckoutUrl(caller, {
    planId: AUTUMN_SAM_ADDON_PLAN_ID,
    successUrl: success.href,
    checkoutSessionParams: {
      ...AUTUMN_CHECKOUT_SESSION_PARAMS,
      cancel_url: back.href,
    },
  });
}

/**
 * Onboarding's starting credits: $1 once, for a new Free account that hasn't
 * bought them. Stripe returns to the onboarding step that offered them.
 */
export async function createStarterOfferCheckoutUrl(
  caller: BillingCaller,
  args: { returnTo: string; origin: string },
) {
  const customer = await autumn.customers.getOrCreate({
    customerId: caller.organizationId,
  });
  if (
    customer.purchases.some(
      (purchase) => purchase.planId === AUTUMN_STARTER_OFFER_PLAN_ID,
    ) ||
    (await customerHasPaidPlan(caller.organizationId))
  )
    throw new AppError(
      "VALIDATION_ERROR",
      "The $5 starting credits are for new accounts, once.",
    );
  const back = (credits: string) => {
    const url = new URL(normalizeAuthRedirect(args.returnTo), args.origin);
    url.searchParams.set("credits", credits);
    return url.href;
  };
  return createCheckoutUrl(caller, {
    planId: AUTUMN_STARTER_OFFER_PLAN_ID,
    successUrl: back("paid"),
    checkoutSessionParams: {
      ...ONE_TIME_CHECKOUT_SESSION_PARAMS,
      cancel_url: back("canceled"),
    },
  });
}

export async function createBillingPortalUrl(
  caller: BillingCaller,
  args: { returnTo: string; origin: string },
) {
  requireOrgPermission(caller, { billing: ["manage"] });
  const { url } = await autumn.billing.openCustomerPortal({
    customerId: caller.organizationId,
    returnUrl: new URL(normalizeAuthRedirect(args.returnTo), args.origin).href,
  });
  return url;
}
