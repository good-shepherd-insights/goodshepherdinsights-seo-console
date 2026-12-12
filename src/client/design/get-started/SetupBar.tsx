import { cn } from "cn";
import type {
  DashboardSetupStepId,
  OverviewCardId,
} from "@/types/schemas/dashboard";
import { SETUP_CARDS, SETUP_STEPS } from "./setupSteps";

/**
 * One segment per dashboard card: solid green when the card has data, dashed
 * green when its step was skipped. Both count as progress.
 */
export function SetupBar({
  ready,
  skipped,
}: {
  ready: Record<OverviewCardId, boolean>;
  skipped: readonly DashboardSetupStepId[];
}) {
  const skippedCards = new Set(
    SETUP_STEPS.filter((step) => skipped.includes(step.id)).flatMap(
      (step) => step.cards,
    ),
  );
  const count = SETUP_CARDS.filter(
    (card) => ready[card.id] || skippedCards.has(card.id),
  ).length;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={SETUP_CARDS.length}
      aria-valuenow={count}
      aria-label="Setup progress"
      className="flex gap-1"
    >
      {SETUP_CARDS.map((card) => {
        const state = ready[card.id]
          ? "ready"
          : skippedCards.has(card.id)
            ? "skipped"
            : null;
        return (
          <span
            key={card.id}
            title={state ? `${card.label} (${state})` : card.label}
            className={cn(
              "h-2 flex-1 rounded-[4px]",
              state === "ready"
                ? "bg-success"
                : state === "skipped"
                  ? "border border-dashed border-success"
                  : "bg-border",
            )}
          />
        );
      })}
    </div>
  );
}
