import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { billingAccountQueryOptions } from "@/client/features/billing/billingAccountQuery";
import { useCreditBalance } from "@/client/features/billing/useCreditBalance";
import { WizardFooter } from "@/client/features/onboarding/WizardFooter";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { createStarterOfferCheckout } from "@/serverFunctions/billing";
import { ONBOARDING_STEPS } from "./onboardingModel";

const OPTIONS = {
  five: {
    title: "$5 of credits",
    price: "$1 once",
    note: "Five times the free credits. A one-time charge, not a subscription.",
    badge: "Best value",
  },
  one: {
    title: "$1 of credits",
    price: "Free",
    note: "No card needed. You can buy more anytime.",
    badge: null,
  },
} as const;

/**
 * Third onboarding step: start with Free's $1 of credits, or pay $1 once for
 * $5. Stripe returns here with `credits` set to paid or canceled.
 */
export function CreditOnboardingStep({
  credits,
  onNext,
  onBack,
}: {
  credits?: "paid" | "canceled";
  onNext: () => void;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const [pick, setPick] = useState<keyof typeof OPTIONS>("five");
  const { totalRemaining } = useCreditBalance();
  const paid = credits === "paid";
  const checkout = useMutation({
    mutationFn: () =>
      createStarterOfferCheckout({
        data: {
          returnTo: `${window.location.pathname}?step=${ONBOARDING_STEPS.indexOf("credits")}`,
        },
      }),
    onSuccess: (url) => window.location.assign(url),
  });
  // Self-hosted apps have no billing, so there's nothing to pick.
  const hosted = isHostedClientAuthMode();
  const skipped = useRef(false);
  useEffect(() => {
    if (hosted || skipped.current) return;
    skipped.current = true;
    onNext();
  }, [hosted, onNext]);
  // Stripe just charged: show the balance with the new credits.
  useEffect(() => {
    if (paid)
      void queryClient.invalidateQueries({
        queryKey: billingAccountQueryOptions().queryKey,
      });
  }, [paid, queryClient]);
  if (!hosted) return null;

  const opening = checkout.isPending || checkout.isSuccess;
  const label = paid
    ? "Continue"
    : opening
      ? "Opening Stripe…"
      : pick === "five"
        ? "Pay $1 and continue"
        : "Continue with $1 free";
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Pick your starting credits
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Credits pay for keyword research, backlinks, rank checks, site audits
          and AI visibility. Search Console data is always free.
        </p>
      </div>
      {paid ? (
        <Alert>
          <AlertTitle>$5 of credits added</AlertTitle>
          <AlertDescription>
            You paid $1. Your balance is ${totalRemaining.toFixed(2)}.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {credits === "canceled" && (
            <Alert>
              <AlertTitle>Payment canceled</AlertTitle>
              <AlertDescription>
                No charge was made. Pick an option to keep going.
              </AlertDescription>
            </Alert>
          )}
          {checkout.isError && (
            <Alert variant="destructive">
              <AlertTitle>Your card wasn’t charged</AlertTitle>
              <AlertDescription>
                {getStandardErrorMessage(checkout.error)} Try again, or start
                with $1 of free credits.
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col gap-3" role="radiogroup">
            {(["five", "one"] as const).map((key) => {
              const option = OPTIONS[key];
              const on = pick === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={opening}
                  onClick={() => setPick(key)}
                  className={cn(
                    "w-full rounded-xl border p-4 text-left transition-colors",
                    on
                      ? "border-2 border-primary bg-muted"
                      : "border-border hover:bg-muted/50",
                  )}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">{option.title}</span>
                    <span className="font-semibold">{option.price}</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">
                    {option.note}
                  </span>
                  {option.badge && (
                    <span className="mt-2 inline-block rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                      {option.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Card payments go through Stripe. The $5 offer is for new accounts,
            once.
          </p>
        </>
      )}
      <WizardFooter
        onBack={opening ? undefined : onBack}
        continueAction={
          <Button
            type="button"
            className="font-semibold"
            disabled={opening}
            onClick={() =>
              paid || pick === "one" ? onNext() : checkout.mutate()
            }
          >
            {label} {!opening && <ArrowRight className="size-4" />}
          </Button>
        }
      />
    </div>
  );
}
