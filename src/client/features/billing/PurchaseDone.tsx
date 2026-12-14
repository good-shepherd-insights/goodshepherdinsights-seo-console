import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { CircleCheck, XIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/client/components/ui/dialog";
import {
  BASE_PLAN_OFFER,
  SAM_ADDON_OFFER,
} from "@/client/features/billing/plan-offers";
import { billingAccountQueryOptions } from "@/client/features/billing/billingAccountQuery";
import {
  takePurchaseStarted,
  type PurchaseKind,
} from "@/client/features/billing/purchaseStarted";
import { useSamPanel } from "@/client/features/sam/SamPanel";
import { SAM_CARD_PARAM } from "@/client/features/sam/samReturn";
import {
  SAM_RECORDS,
  SAM_RECORDS_HEADLINE,
  SamFeatureGrid,
  useSamPersonalization,
} from "@/client/features/sam/SamSellingPoints";
import { BILLING_ROUTE, PLAN_TOP_UP_DISCOUNT_RANGE } from "@/shared/billing";

type Perk = { title: string; text: string; action?: ReactNode };

/**
 * Shown once after Stripe or Autumn sends the buyer back with `?bought=`
 * (plan or sam): what they just got and how to use it. Onboarding's $5
 * starting credits say so on their own step.
 */
export function PurchaseDone({ projectId }: { projectId: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const panel = useSamPanel();
  const bought = useLocation({
    select: ({ searchStr }) => new URLSearchParams(searchStr).get("bought"),
  });
  // Bought from a card's Analyze with SAM: that card starts its analysis
  // behind this dialog (useAnalyzeWithSam), and the dialog leads back to it.
  const forCard = useLocation({
    select: ({ searchStr }) =>
      new URLSearchParams(searchStr).has(SAM_CARD_PARAM),
  });
  // Which purchase stays set while the dialog closes, so its closing frames
  // never fall through to the other purchase's content.
  const [shown, setShown] = useState<PurchaseKind>("plan");
  const [isOpen, setIsOpen] = useState(false);
  const [toCard, setToCard] = useState(false);
  useEffect(() => {
    if (bought !== "plan" && bought !== "sam") return;
    // Off the address, so a reload or a shared link doesn't show it again.
    // The router's location: window's lags a replace by a microtask.
    const url = new URL(router.history.location.href, window.location.origin);
    url.searchParams.delete("bought");
    router.history.replace(url.pathname + url.search + url.hash);
    // Only a checkout this browser started, once the account shows it.
    if (!takePurchaseStarted(bought)) return;
    const withCard = bought === "sam" && forCard;
    void queryClient
      .fetchQuery({ ...billingAccountQueryOptions(), staleTime: 0 })
      .then((account) => {
        const confirmed =
          bought === "sam"
            ? account.hasSamAddon
            : account.planStatus !== "free";
        if (!confirmed) return;
        setShown(bought);
        setToCard(withCard);
        setIsOpen(true);
      })
      .catch(() => undefined);
  }, [bought, forCard, queryClient, router]);
  const close = () => setIsOpen(false);

  const link = (to: string, label: string) => (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={<Link to={to} onClick={close} />}
    >
      {label}
    </Button>
  );
  const samButton = (label: string, open: () => void) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        close();
        open();
      }}
    >
      {label}
    </Button>
  );

  const plan = {
    title: "You’re on the Plan",
    line: `$${BASE_PLAN_OFFER.monthlyCreditsUsd} of credits are in your balance now, and you get $${BASE_PLAN_OFFER.monthlyCreditsUsd} more every month.`,
    small: `You pay $${BASE_PLAN_OFFER.priceUsd} a month. Manage your Plan in Billing.`,
    main: "Got it",
    perks: [
      {
        title: "Add every website you work on",
        text: "Projects are unlimited now, one for each site.",
        action: link("/projects", "Add a project"),
      },
      {
        title: "Bring your team",
        text: "Invite as many teammates as you need.",
        action: link("/settings/organization", "Invite a teammate"),
      },
      {
        title: "Pay less for extra credits",
        text: `Credit packs are ${PLAN_TOP_UP_DISCOUNT_RANGE} off for Plan members.`,
        action: link(BILLING_ROUTE, "See credit packs"),
      },
      ...(panel && panel.hasSam === false
        ? [
            {
              title: "Get answers, not just charts",
              text: "Add SAM to have your data explained and your next steps listed.",
              action: samButton("About SAM", panel.showPitch),
            },
          ]
        : []),
    ] satisfies Perk[],
  };
  const done = plan;

  return (
    <Dialog open={isOpen} onOpenChange={(next) => !next && close()}>
      {shown === "sam" ? (
        <SamOn projectId={projectId} toCard={toCard} onClose={close} />
      ) : (
        <DialogContent className="gap-5 p-6 sm:max-w-2xl sm:p-8">
          <div className="flex items-start gap-3.5 pr-6">
            <CircleCheck
              aria-hidden
              className="size-9 shrink-0 text-emerald-400"
            />
            <div>
              <DialogTitle className="text-2xl font-medium tracking-tight">
                {done.title}
              </DialogTitle>
              <DialogDescription className="mt-1 text-[15px]">
                {done.line}
              </DialogDescription>
            </div>
          </div>
          <div>
            <p className="mb-2.5 text-xs font-medium tracking-wide text-muted-foreground">
              WHAT YOU CAN DO NOW
            </p>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {done.perks.map((perk: Perk) => (
                <li
                  key={perk.title}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5"
                >
                  <span className="min-w-0 flex-[1_1_15rem]">
                    <strong className="block font-medium">{perk.title}</strong>
                    <span className="mt-0.5 block text-muted-foreground">
                      {perk.text}
                    </span>
                  </span>
                  {perk.action}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex-[1_1_16rem] text-xs text-muted-foreground">
              {done.small}
            </p>
            <Button size="lg" onClick={close}>
              {done.main}
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

/**
 * After buying SAM: the records behind its answers, what it does, and what
 * the add-on holds. `toCard` when bought from a card's Analyze with SAM,
 * whose analysis is already running behind this dialog.
 */
function SamOn({
  projectId,
  toCard,
  onClose,
}: {
  projectId: string | null;
  toCard: boolean;
  onClose: () => void;
}) {
  const panel = useSamPanel();
  const { business } = useSamPersonalization(projectId);
  const canChat = Boolean(panel && projectId);
  const openChat = () => {
    onClose();
    panel?.openChat();
  };
  const button = "h-11 rounded-[10px] px-[18px] text-[15px]";
  const outline = `${button} font-normal`;
  const facts: { term: string; detail: ReactNode }[] = [
    {
      term: "SAM credits",
      detail: `$${SAM_ADDON_OFFER.monthlyCreditsUsd.toFixed(2)} ready now`,
    },
    {
      term: "Every month",
      detail: `$${SAM_ADDON_OFFER.monthlyCreditsUsd} more, for $${SAM_ADDON_OFFER.priceUsd}`,
    },
    { term: "Usage credits", detail: "SAM asks first" },
    {
      term: "Manage",
      detail: (
        <Link
          to={BILLING_ROUTE}
          onClick={onClose}
          className="text-foreground/80 underline hover:text-foreground"
        >
          Billing
        </Link>
      ),
    },
  ];

  return (
    <DialogContent
      showCloseButton={false}
      className="block gap-0 rounded-2xl bg-card p-0 text-[15px] leading-[1.4] text-foreground shadow-[0_24px_64px_rgba(0,0,0,0.5)] sm:max-w-[1036px]"
    >
      <DialogClose
        render={
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-3 right-3 text-muted-foreground"
          />
        }
      >
        <XIcon className="size-[18px]" />
        <span className="sr-only">Close</span>
      </DialogClose>
      <div className="grid md:grid-cols-[1fr_340px]">
        <div className="px-6 pt-9 pb-[30px] sm:pr-9 sm:pl-10">
          <DialogTitle className="pr-12 text-[26px] leading-[1.25] font-medium tracking-[-0.02em]">
            SAM is on
          </DialogTitle>
          <DialogDescription className="mt-2 text-base text-foreground/80">
            {toCard
              ? "It's already working on the card you were on."
              : `Ask it anything about ${business ?? "your site"}, or click Analyze with SAM on any card.`}
          </DialogDescription>
          <div className="mt-[22px] border-t border-border pt-5">
            <p className="text-xl font-semibold tracking-[-0.01em]">
              <span className="text-primary">{SAM_RECORDS_HEADLINE}</span>{" "}
              behind every answer
            </p>
            <div className="mt-3.5">
              <div
                aria-hidden
                className="flex h-3.5 gap-0.5 overflow-hidden rounded-[7px]"
              >
                {SAM_RECORDS.map(({ label, count, share }, index) => (
                  <span
                    key={label}
                    title={`${label} ${count}`}
                    className="block h-full"
                    style={{ width: `${share}%`, background: shade(index) }}
                  />
                ))}
              </div>
              <p className="mt-3 text-sm leading-[2]">
                {SAM_RECORDS.map(({ label, count }, index) => (
                  <span
                    key={label}
                    className="mr-4 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span
                      aria-hidden
                      className="size-2.5 rounded-[2px]"
                      style={{ background: shade(index) }}
                    />
                    <span className="text-foreground/80">{label}</span> {count}
                  </span>
                ))}
              </p>
            </div>
          </div>
          <div className="mt-[18px]">
            <SamFeatureGrid compact />
          </div>
        </div>
        <div className="flex flex-col border-border px-6 pt-9 pb-[30px] max-md:border-t md:border-l md:pr-10 md:pl-8">
          <dl className="border-b border-border md:mt-[30px]">
            {facts.map(({ term, detail }) => (
              <div
                key={term}
                className="grid grid-cols-[120px_1fr] gap-3 border-t border-border py-2.5"
              >
                <dt className="text-sm text-muted-foreground">{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-auto flex flex-col gap-2.5 pt-[22px]">
            {toCard ? (
              <Button className={button} onClick={onClose}>
                Back to my card
              </Button>
            ) : null}
            {canChat ? (
              <Button
                variant={toCard ? "outline" : "default"}
                className={toCard ? outline : button}
                onClick={openChat}
              >
                Open SAM chat
              </Button>
            ) : null}
            {projectId ? (
              <Button
                variant="outline"
                className={outline}
                nativeButton={false}
                render={
                  <Link
                    to="/p/$projectId/context"
                    params={{ projectId }}
                    onClick={onClose}
                  />
                }
              >
                Open Context
              </Button>
            ) : null}
            {!toCard && !canChat ? (
              <Button className={button} onClick={onClose}>
                Got it
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </DialogContent>
  );
}

// The records bar's shades: the brand colour, darker for each smaller set.
function shade(index: number) {
  const darken = [0, 15, 30, 45, 60, 70][index] ?? 70;
  return `color-mix(in srgb, var(--primary), black ${darken}%)`;
}
