import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";
import {
  getDashboardActivation,
  saveDashboardSetupProgress,
} from "@/serverFunctions/dashboard";
import type { DashboardSetupStepId } from "@/types/schemas/dashboard";
import { Check } from "lucide-react";
import { SETUP_CARDS, SETUP_STEPS, turnsOnLine } from "./setupSteps";
import { SetupBar } from "./SetupBar";
import { stepContent } from "./StepPanels";
import { dashboardSetupKey, useSetupProgress } from "./useSetupProgress";

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * One page: the steps on the left, the current one on the right. Each step
 * fills dashboard cards; the person comes back to the step they left.
 */
export function GetStartedPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const progress = useSetupProgress(projectId);
  const activationQuery = useQuery({
    queryKey: ["dashboardActivation", projectId],
    queryFn: () => getDashboardActivation({ data: { projectId } }),
  });
  const [picked, setPicked] = useState<DashboardSetupStepId>();
  const save = useMutation({
    mutationFn: (input: {
      step: DashboardSetupStepId;
      skipped?: DashboardSetupStepId;
    }) => saveDashboardSetupProgress({ data: { projectId, ...input } }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: dashboardSetupKey(projectId) }),
  });

  const { setup, answers, isDone } = progress;
  const failed = progress.setupQuery.isError
    ? progress.setupQuery
    : activationQuery.isError
      ? activationQuery
      : null;
  if (failed && (!setup || !activationQuery.data))
    return (
      <div className="px-4 py-4 md:px-6 md:py-6">
        <QueryError
          error={failed.error}
          fallback="Failed to load Get started"
          onRetry={() => void failed.refetch()}
          isRetrying={failed.isFetching}
        />
      </div>
    );
  if (answers.failed)
    return (
      <div className="px-4 py-4 md:px-6 md:py-6">
        <QueryError
          error={answers.error}
          fallback="Failed to load your project details"
          onRetry={answers.retry}
          isRetrying={answers.isRetrying}
        />
      </div>
    );
  const activation = activationQuery.data;
  if (!progress.loaded || !setup || !activation)
    return (
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );

  // Where the person left off; on a first visit, the first step not done.
  const currentId =
    picked ?? setup.currentStep ?? progress.nextOpen?.id ?? SETUP_STEPS[0].id;
  const index = SETUP_STEPS.findIndex((step) => step.id === currentId);
  const current = SETUP_STEPS[index];
  const next = SETUP_STEPS[index + 1];
  const previous = SETUP_STEPS[index - 1];
  const content = stepContent({
    step: current.id,
    projectId,
    activation,
    setup,
    answers,
  });

  const goTo = (step: DashboardSetupStepId, skipped?: DashboardSetupStepId) => {
    setPicked(step);
    save.mutate({ step, skipped });
  };
  const toDashboard = () =>
    void navigate({ to: "/p/$projectId", params: { projectId } });
  const currentDone = isDone(current.id);
  // Skipping the last step settles setup: back to the dashboard.
  const skip = () =>
    next
      ? goTo(next.id, current.id)
      : save.mutate(
          { step: current.id, skipped: current.id },
          { onSuccess: toDashboard },
        );

  const values = answers.answers!;
  const subtitle = (id: DashboardSetupStepId, short: string) => {
    if (id === "website" && values.website) return values.website;
    if (id === "business" && isDone("business")) {
      const competitors = values.competitors
        ? values.competitors.split(", ").length
        : 0;
      const business = values.business_overview.trim().split(/[.\n]/)[0];
      return [business, competitors ? plural(competitors, "competitor") : ""]
        .filter(Boolean)
        .join(" · ");
    }
    return short;
  };
  // Steps 1 to 3 are what onboarding asks.
  const group = (id: DashboardSetupStepId, fallback: string) =>
    setup.onboardingCompleted &&
    isDone(id) &&
    (id === "website" || id === "business" || id === "gsc")
      ? "Done during onboarding"
      : fallback;
  const turnsOn = turnsOnLine(current);

  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8 pb-18 text-[15px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] leading-tight font-medium tracking-[-0.02em]">
            Set up your dashboard
          </h1>
          <p className="mt-1 text-muted-foreground">
            {activation.domain ? `${activation.domain} · ` : ""}
            {SETUP_STEPS.length} short steps. Each one turns on cards on your
            dashboard.
          </p>
        </div>
        <Button
          variant="outline"
          className="h-11 px-4"
          nativeButton={false}
          render={<Link to="/p/$projectId" params={{ projectId }} />}
        >
          See dashboard
        </Button>
      </div>

      <section
        aria-label="Setup progress"
        className="flex flex-col gap-3 rounded-xl bg-card p-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-xl font-medium">
            {progress.cardsReady} of {SETUP_CARDS.length} dashboard cards are
            ready
          </h2>
          <span className="text-sm text-muted-foreground">
            {plural(progress.doneCount, "step")} done · {progress.leftCount} to
            go
          </span>
        </div>
        <SetupBar ready={setup.ready} skipped={setup.skipped} />
        <p className="text-sm text-muted-foreground">
          Each step turns on one or more cards on your Overview. You can stop
          any time and pick up at the same step.
        </p>
      </section>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <nav
          aria-label="Setup steps"
          className="flex w-full flex-col gap-0.5 rounded-xl bg-card px-2.5 pt-1.5 pb-2.5 lg:sticky lg:top-4 lg:w-[380px] lg:flex-none"
        >
          {SETUP_STEPS.map((step, position) => {
            const done = isDone(step.id);
            const active = step.id === current.id;
            const skipped = !done && setup.skipped.includes(step.id);
            const heading = group(step.id, step.group);
            const previousStep = SETUP_STEPS[position - 1];
            const newGroup =
              !previousStep ||
              group(previousStep.id, previousStep.group) !== heading;
            return (
              <div key={step.id} className="contents">
                {newGroup ? (
                  <h3 className="mx-3 mt-3 mb-1 text-[13px] font-medium text-muted-foreground">
                    {heading}
                  </h3>
                ) : null}
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2 text-left",
                    active ? "bg-muted" : "hover:bg-muted/50",
                  )}
                  onClick={() => goTo(step.id)}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex size-7 flex-none items-center justify-center rounded-full text-[13px]",
                      active
                        ? "bg-primary font-semibold text-primary-foreground"
                        : done
                          ? "bg-success/15 text-success"
                          : "border border-border text-muted-foreground",
                    )}
                  >
                    {done && !active ? (
                      <Check className="size-3.5" strokeWidth={3} />
                    ) : (
                      position + 1
                    )}
                  </span>
                  <span className="min-w-0 flex-auto">
                    <span
                      className={cn(
                        "block",
                        active && "font-medium",
                        !done && !active && "text-foreground/80",
                      )}
                    >
                      {step.title}
                    </span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {subtitle(step.id, step.short)}
                    </span>
                  </span>
                  <span className="flex-none text-[13px]">
                    {active ? (
                      <span className="font-medium text-primary">
                        You are here
                      </span>
                    ) : done ? (
                      <span className="text-success">Done</span>
                    ) : skipped ? (
                      <span className="text-muted-foreground">Skipped</span>
                    ) : null}
                  </span>
                </button>
              </div>
            );
          })}
        </nav>

        <section
          aria-labelledby="step-title"
          className="flex w-full min-w-0 flex-1 flex-col gap-5"
        >
          <div className="flex flex-col gap-5 rounded-xl bg-card p-6">
            <div>
              <h2 id="step-title" className="text-[22px] font-medium">
                {current.title}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Step {index + 1} of {SETUP_STEPS.length}
                {turnsOn ? ` · ${turnsOn}` : ""}
                {currentDone ? " · Done" : ""}
              </p>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-6 gap-y-4">
              <div>
                <h3 className="mb-1 font-medium">What you get</h3>
                <p className="text-foreground/80">{current.get}</p>
              </div>
              <div>
                <h3 className="mb-1 font-medium">Why it matters</h3>
                <p className="text-foreground/80">{current.why}</p>
              </div>
            </div>
            <div className="flex flex-col gap-4 border-t pt-4">{content}</div>
          </div>
          {save.isError ? (
            <p role="alert" className="text-sm text-destructive">
              Could not save your place. Try again.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            {previous ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 px-3.5"
                onClick={() => goTo(previous.id)}
              >
                ← Back
              </Button>
            ) : null}
            {currentDone ? null : (
              <Button
                type="button"
                variant="link"
                className="h-11 px-3.5 text-foreground/80 underline underline-offset-4"
                onClick={skip}
              >
                Skip this step
              </Button>
            )}
            <span className="flex-auto" />
            {/* Always shown; disabled until the step is done, then the primary action. */}
            <Button
              type="button"
              className="h-11 px-4.5"
              disabled={!currentDone}
              onClick={next ? () => goTo(next.id) : toDashboard}
            >
              {next ? `Next: ${next.title}` : "See dashboard"}
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
