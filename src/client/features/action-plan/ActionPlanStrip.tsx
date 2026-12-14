import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { plural } from "@/client/design/audit/auditReportFormat";
import { SETUP_STEPS } from "@/client/design/get-started/setupSteps";
import type { useSetupProgress } from "@/client/design/get-started/useSetupProgress";
import { formatRunDay } from "@/client/features/dashboard/cardParts";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import { getSavedActionPlan } from "@/serverFunctions/actionPlan";
import {
  getDashboardActivation,
  getDashboardOverview,
  getDashboardToolRuns,
} from "@/serverFunctions/dashboard";
import { getSavedKeywords } from "@/serverFunctions/keywords";
import { getIssueDescriptor } from "@/shared/audit-issues";
import { actionPlanDoneQueryOptions } from "./ActionPlanPage";

/** The first sentence of a step's why, without the plan's stress marks. */
function firstSentence(text: string) {
  const plain = text.replace(/\*\*/g, "");
  const end = plain.search(/[.!?](\s|$)/);
  return end === -1 ? plain : plain.slice(0, end + 1);
}

/**
 * The dashboard's strip once Getting Started is finished: how much of the
 * Action plan is done, the next step, and the way into the plan. Reads the
 * saved plan only; the plan page is where a plan is made.
 */
export function ActionPlanStrip({
  projectId,
  setup,
}: {
  projectId: string;
  /** The dashboard's own progress, so this panel adds no setup request. */
  setup: ReturnType<typeof useSetupProgress>;
}) {
  const planQuery = useQuery({
    queryKey: ["actionPlan", projectId, "saved"],
    queryFn: () => getSavedActionPlan({ data: { projectId } }),
  });
  const doneQuery = useQuery(actionPlanDoneQueryOptions(projectId));
  const analyze = useAnalyzeWithSam("Your action plan");
  if (planQuery.isPending) return null;

  const plan = planQuery.data ?? null;
  if (!plan) return <MakePlanPanel projectId={projectId} setup={setup} />;
  const steps = plan.steps;
  const done = new Set((doneQuery.data ?? []).map((row) => row.stepKey));
  const doneCount = steps.filter((step) => done.has(step.key)).length;
  const nextIndex = steps.findIndex((step) => !done.has(step.key));
  const next = nextIndex >= 0 ? steps[nextIndex] : null;

  return (
    <div className="space-y-3">
      <section
        aria-label="Your action plan"
        className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-border bg-card px-5 py-4"
      >
        <div className="flex min-w-[200px] flex-[0_1_240px] flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">Your action plan</span>
            <span className="text-sm text-muted-foreground">
              {doneCount} of {steps.length} done
            </span>
          </div>
          {steps.length ? (
            <div
              role="progressbar"
              aria-label="Action plan steps done"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={doneCount}
              className="flex gap-1"
            >
              {steps.map((step) => (
                <span
                  key={step.key}
                  className={cn(
                    "h-1.5 flex-1 rounded-full",
                    done.has(step.key) ? "bg-primary" : "bg-muted",
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>
        <div className="min-w-0 flex-[1_1_320px]">
          {next ? (
            <>
              <div>
                <span className="text-muted-foreground">
                  Next, step {nextIndex + 1}:
                </span>{" "}
                {next.title}
              </div>
              <div className="mt-0.5 text-sm text-muted-foreground">
                {firstSentence(next.why)}
              </div>
            </>
          ) : (
            <div>
              {steps.length
                ? "Every step is done. Update the plan to see what comes next."
                : "Your plan has no steps yet. Run more tools, then update it."}
            </div>
          )}
        </div>
        <span className="ml-auto inline-flex items-center gap-4">
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <Link
                to="/p/$projectId/reports/action-plan"
                params={{ projectId }}
              />
            }
          >
            Open plan
          </Button>
          {analyze.button}
        </span>
      </section>
      {analyze.insight}
    </div>
  );
}

const rowClass = "flex items-center gap-2 text-sm";
const endClass = "ml-auto whitespace-nowrap text-muted-foreground";

/**
 * The dashboard's panel before a plan exists: what the plan will read. Uses
 * the dashboard's cached queries, so it sends no request of its own.
 */
function MakePlanPanel({
  projectId,
  setup,
}: {
  projectId: string;
  setup: ReturnType<typeof useSetupProgress>;
}) {
  const activation = useQuery({
    queryKey: ["dashboardActivation", projectId],
    queryFn: () => getDashboardActivation({ data: { projectId } }),
  }).data;
  const audit = useQuery({
    queryKey: ["dashboardOverview", projectId],
    queryFn: () => getDashboardOverview({ data: { projectId } }),
  }).data?.audit;
  const runs = useQuery({
    queryKey: ["dashboardToolRuns", projectId],
    queryFn: () => getDashboardToolRuns({ data: { projectId } }),
  }).data;
  const savedCount = useQuery({
    queryKey: ["savedKeywords", projectId, "dashboard"],
    queryFn: () =>
      getSavedKeywords({
        data: { projectId, pageSize: 50, sort: "fetchedAt", order: "desc" },
      }),
  }).data?.totalCount;

  const done = SETUP_STEPS.filter((step) => setup.isDone(step.id));
  const skipped = SETUP_STEPS.filter((step) => !setup.isDone(step.id));
  const keywordRun = runs?.keywordResearch;
  const results = [
    audit && { label: "Site scan", end: formatRunDay(audit.startedAt) },
    keywordRun && {
      label: `Keyword research for “${keywordRun.target}”`,
      end: formatRunDay(keywordRun.ranAt),
    },
    runs?.domainOverview && {
      label: "Domain overview",
      end: formatRunDay(runs.domainOverview.ranAt),
    },
    runs?.backlinks && {
      label: "Backlinks",
      end: formatRunDay(runs.backlinks.ranAt),
    },
    activation?.gsc.connected && { label: "Search Console", end: "Connected" },
    activation?.ga4.connected && {
      label: "Google Analytics",
      end: "Connected",
    },
  ].filter((row) => !!row);
  const ideas = keywordRun?.resultCount;
  const stats = [
    audit && { value: audit.pagesCrawled, label: "pages scanned" },
    runs?.backlinks?.snapshot?.referringDomains != null && {
      value: runs.backlinks.snapshot.referringDomains,
      label: "sites link to you",
    },
    runs?.domainOverview?.organicKeywords != null && {
      value: runs.domainOverview.organicKeywords,
      label: "keywords you rank for",
    },
    ideas != null && {
      value: ideas,
      label: savedCount
        ? `keyword ideas, ${savedCount.toLocaleString()} saved`
        : "keyword ideas",
    },
  ].filter((stat) => !!stat);
  const issues = (audit?.topIssues ?? []).flatMap((issue) => {
    const title = getIssueDescriptor(issue.issueType)?.title;
    return title ? [{ title, count: issue.count }] : [];
  });

  return (
    <section
      aria-labelledby="make-plan-title"
      className="flex flex-col gap-5 rounded-xl border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 max-w-160">
          <h2 id="make-plan-title" className="text-xl font-medium">
            Your action plan is ready to make
          </h2>
          <p className="mt-1 text-foreground/80">
            It puts the next steps for {activation?.domain || "your site"} in
            order, from the {plural(done.length, "setup step")} you finished
            {results.length
              ? ` and the ${plural(results.length, "result")} below`
              : ""}
            .
          </p>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2">
          {skipped.length ? (
            <Link
              to="/p/$projectId/get-started"
              params={{ projectId }}
              className="py-3 text-sm underline-offset-4 hover:underline"
            >
              Finish skipped steps
            </Link>
          ) : null}
          <Button
            className="h-12 px-5.5 text-base font-semibold"
            nativeButton={false}
            render={
              <Link
                to="/p/$projectId/reports/action-plan"
                params={{ projectId }}
              />
            }
          >
            Make my plan
            <ArrowRight aria-hidden />
          </Button>
        </div>
      </div>
      <div className="grid gap-3 md:auto-cols-fr md:grid-flow-col">
        <div className="flex flex-col gap-3 rounded-lg bg-background p-4">
          <h3 className="flex items-baseline justify-between gap-2 font-medium">
            Getting Started
            <span className="text-sm font-normal text-muted-foreground">
              {done.length} of {SETUP_STEPS.length} done
            </span>
          </h3>
          {/* SetupBar's look, one segment per step to match the count above. */}
          <div
            role="progressbar"
            aria-label="Setup steps done"
            aria-valuemin={0}
            aria-valuemax={SETUP_STEPS.length}
            aria-valuenow={done.length}
            className="flex gap-1"
          >
            {SETUP_STEPS.map((step) => (
              <span
                key={step.id}
                title={step.title}
                className={cn(
                  "h-2 flex-1 rounded-[4px]",
                  setup.isDone(step.id)
                    ? "bg-success"
                    : setup.setup?.skipped.includes(step.id)
                      ? "border border-dashed border-success"
                      : "bg-border",
                )}
              />
            ))}
          </div>
          {done.length ? (
            <ul className="flex flex-col gap-2">
              {done.map((step) => (
                <li key={step.id} className={rowClass}>
                  <Check
                    aria-hidden
                    className="size-4 flex-none text-success"
                  />
                  {step.title}
                </li>
              ))}
            </ul>
          ) : null}
          {skipped.length ? (
            <p className="border-t pt-3 text-sm text-muted-foreground">
              Skipped: {skipped.map((step) => step.title).join(", ")}
            </p>
          ) : null}
        </div>
        {results.length ? (
          <div className="flex flex-col gap-3 rounded-lg bg-background p-4">
            <h3 className="font-medium">Your results so far</h3>
            <ul className="flex flex-col gap-2">
              {results.map((row) => (
                <li key={row.label} className={rowClass}>
                  {row.label}
                  <span className={endClass}>{row.end}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {stats.length || issues.length ? (
          <div className="flex flex-col gap-3 rounded-lg bg-background p-4">
            <h3 className="font-medium">Found so far</h3>
            {stats.length ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                {stats.map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse">
                    <dt className="text-sm text-muted-foreground">
                      {stat.label}
                    </dt>
                    <dd className="text-[1.75rem] leading-9 font-medium tracking-tight tabular-nums">
                      {stat.value.toLocaleString()}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {issues.length ? (
              <ul
                className={cn(
                  "flex flex-col gap-2",
                  stats.length && "border-t pt-3",
                )}
              >
                {issues.map((issue) => (
                  <li key={issue.title} className={rowClass}>
                    {issue.title}
                    <span className={endClass}>
                      {plural(issue.count, "page")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
