import { XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ErrorState } from "@/client/components/ErrorState";
import { Button } from "@/client/components/ui/button";
import { SAM_ADDON_OFFER } from "@/client/features/billing/plan-offers";
import { useSamAddonCheckout } from "@/client/features/billing/SamAddonCard";
import { useCanManageBilling } from "@/client/features/team/organizationQueries";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { samCardReturnPath } from "@/client/features/sam/samReturn";
import {
  SAM_RECORDS,
  SAM_RECORDS_HEADLINE,
  SamFeatureGrid,
  useSamPersonalization,
} from "@/client/features/sam/SamSellingPoints";

/**
 * What SAM does and what it costs, for an organization without the add-on:
 * the SAM page shows it, and so does Analyze with SAM. `onClose` adds the
 * close button and Not now. `card`, from Analyze with SAM, brings the buyer
 * back to that card. `projectId` fills the goal line in from Context.
 */
export function SamPitch({
  projectId,
  card,
  question,
  onClose,
}: {
  projectId?: string | null;
  card?: string;
  /** What the buyer asked in Analyze with SAM; the analysis answers it after. */
  question?: string | null;
  onClose?: () => void;
}) {
  const canManage = useCanManageBilling();
  const checkout = useSamAddonCheckout();
  const { business, competitor } = useSamPersonalization(projectId);

  const lead: ReactNode = !projectId
    ? "Put them to work."
    : business || competitor
      ? "Put them to work. We filled this in from your Context."
      : "Put them to work. Add your business and competitors in Context.";

  return (
    <section
      aria-labelledby="sam-pitch-title"
      className="relative rounded-2xl border border-border bg-card text-[15px] leading-[1.4] text-foreground shadow-[0_24px_64px_rgba(0,0,0,0.5)]"
    >
      {onClose ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-3 right-3 text-muted-foreground"
        >
          <XIcon className="size-[18px]" />
        </Button>
      ) : null}
      <div className="rounded-t-2xl border-b border-border bg-background/50 px-6 pt-8 pb-6 sm:px-10">
        <h2
          id="sam-pitch-title"
          className="m-0 pr-10 text-[30px] leading-[1.2] font-semibold tracking-[-0.02em]"
        >
          <span className="text-primary">{SAM_RECORDS_HEADLINE}</span> behind
          every SAM answer.
        </h2>
        <p className="mt-2 text-base text-foreground/80">
          ChatGPT and other general AI tools don't have them. SAM checks them
          every time.
        </p>
        <ul className="mt-[22px] grid grid-cols-3 gap-y-3 sm:grid-cols-6">
          {SAM_RECORDS.map(({ label, count }) => (
            <li
              key={label}
              className="border-l border-input px-3.5 first:border-l-0 first:pl-0 max-sm:nth-4:border-l-0 max-sm:nth-4:pl-0"
            >
              <p className="text-[22px] font-medium tracking-[-0.01em] tabular-nums">
                {count}
              </p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                {label}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3.5 text-[13px] text-muted-foreground">
          Property, permit, 311, crime, crash, foreclosure, code-notice and
          rental records, matched to 24 counties, 538 ZIPs and 379 towns.
        </p>
      </div>
      <div className="px-6 pt-[26px] pb-[30px] sm:px-10">
        <p className="text-sm text-muted-foreground">{lead}</p>
        <p className="mt-2 text-[22px] leading-[1.6] font-medium tracking-[-0.01em]">
          Help{" "}
          <span className="text-primary">{business ?? "your business"}</span>{" "}
          get more customers than{" "}
          <span className="whitespace-nowrap">
            <span className="text-primary">
              {competitor ?? "your competitors"}
            </span>
            .
          </span>
        </p>
        <div className="mt-[18px]">
          <SamFeatureGrid />
        </div>
        <div className="mt-[22px] flex flex-wrap items-center gap-3">
          {canManage ? (
            <>
              <Button
                pending={checkout.isPending}
                disabled={checkout.isPending}
                onClick={() =>
                  checkout.mutate(
                    card ? samCardReturnPath(card, question) : undefined,
                  )
                }
                className="rounded-[10px] px-[18px] text-[15px]"
              >
                Add SAM
              </Button>
              {onClose ? (
                <Button
                  variant="outline"
                  onClick={onClose}
                  className="rounded-[10px] px-[18px] text-[15px] font-normal"
                >
                  Not now
                </Button>
              ) : null}
            </>
          ) : (
            <p role="status">Ask an owner of your organization to add SAM.</p>
          )}
          <p className="flex-[1_1_auto] text-right text-sm text-muted-foreground">
            ${SAM_ADDON_OFFER.priceUsd} a month, $
            {SAM_ADDON_OFFER.monthlyCreditsUsd} of SAM credits included
            <br />
            Cancel anytime in Billing
          </p>
        </div>
        {checkout.isError ? (
          <div className="mt-4">
            <ErrorState
              variant="inline"
              message={getStandardErrorMessage(
                checkout.error,
                "We couldn't open Stripe. Please try again.",
              )}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
