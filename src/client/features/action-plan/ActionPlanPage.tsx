/* eslint-disable max-lines -- page-only orchestration stays colocated */
import { Fragment, useState, type ReactNode } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ListChecks } from "lucide-react";
import { cn } from "cn";
import { CardShell } from "@/client/components/CardShell";
import { EmptyState } from "@/client/components/EmptyState";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { QueryError } from "@/client/components/QueryState";
import { refreshHeaders, useRefresh } from "@/client/components/SavedResult";
import { SkeletonCard } from "@/client/components/SkeletonPresets";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { usePrintDocument } from "@/client/components/PrintDocument";
import { useSetupProgress } from "@/client/design/get-started/useSetupProgress";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import {
  getActionPlan,
  getActionPlanDone,
  prepareActionPlanShare,
  setActionPlanStepDone,
} from "@/serverFunctions/actionPlan";
import { getReport } from "@/serverFunctions/reports";
import {
  reportQueryKey,
  ShareReportModal,
} from "@/client/features/reports/shared";
import { ActionPlanPdf } from "./ActionPlanPdf";
import type {
  ActionPlan,
  ActionPlanStatus,
  ActionPlanStep,
  ActionPlanTool,
} from "@/shared/action-plan";

const actionPlanQueryKey = (projectId: string) =>
  ["actionPlan", projectId] as const;

/**
 * The saved Action plan. Shared with whatever else shows the plan, such as a
 * dashboard entry or the PDF: they read this query and need nothing else.
 */
const actionPlanQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: actionPlanQueryKey(projectId),
    queryFn: (ctx) =>
      getActionPlan({ headers: refreshHeaders(ctx), data: { projectId } }),
    staleTime: 10 * 60_000,
  });

const actionPlanDoneKey = (projectId: string) =>
  ["actionPlan", projectId, "done"] as const;

/** The steps a project marked done, by step key. */
export const actionPlanDoneQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: actionPlanDoneKey(projectId),
    queryFn: () => getActionPlanDone({ data: { projectId } }),
  });

/**
 * Whether the Action plan is open: it unlocks once every Get started step is
 * done or skipped. For entry points such as the dashboard.
 */
function useActionPlanUnlocked(projectId: string) {
  const progress = useSetupProgress(projectId);
  return {
    loaded: progress.loaded,
    unlocked: progress.loaded && progress.openCount === 0,
    openCount: progress.openCount,
  };
}

const TOOL_ROUTES = {
  audit: "/p/$projectId/audit",
  "local-seo": "/p/$projectId/local-seo",
  "search-performance": "/p/$projectId/search-performance",
  backlinks: "/p/$projectId/backlinks",
  "ai-visibility": "/p/$projectId/ai-visibility",
  integrations: "/p/$projectId/settings/integrations",
  context: "/p/$projectId/context",
} as const satisfies Record<ActionPlanTool, string>;

// A dot per area, never a score: green is close, amber has room, coral is first to fix.
const STATUS: Record<ActionPlanStatus, { label: string; dot: string }> = {
  close: { label: "Close to competitors", dot: "bg-success" },
  room: { label: "Room to grow", dot: "bg-warning" },
  opportunity: { label: "Room to grow", dot: "bg-warning" },
  fix: { label: "Fix first", dot: "bg-chart-2" },
};

const STATUS_LEGEND: ActionPlanStatus[] = ["close", "room", "fix"];

function StatusDot({ status }: { status: ActionPlanStatus }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        STATUS[status].dot,
      )}
    />
  );
}

const formatDay = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "";

/** Plan text, with the numbers it marks in **double asterisks** stressed. */
function Rich({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

function ToolLink({
  projectId,
  tool,
  children,
}: {
  projectId: string;
  tool: ActionPlanTool;
  children: ReactNode;
}) {
  return (
    <Button
      variant="outline"
      nativeButton={false}
      render={<Link to={TOOL_ROUTES[tool]} params={{ projectId }} />}
    >
      {children}
    </Button>
  );
}

export function ActionPlanPage({ projectId }: { projectId: string }) {
  const gate = useActionPlanUnlocked(projectId);
  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        {!gate.loaded ? (
          <SkeletonCard />
        ) : !gate.unlocked ? (
          <>
            <PageHeader
              backLink={
                <BackLink to="/p/$projectId/reports" params={{ projectId }}>
                  Reports
                </BackLink>
              }
              title="Action plan"
            />
            <EmptyState
              icon={ListChecks}
              title="Your action plan opens when you finish Getting Started"
              description={`${gate.openCount} ${gate.openCount === 1 ? "step is" : "steps are"} left. The plan is built from your answers and the tools you run there.`}
              action={
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      to="/p/$projectId/get-started"
                      params={{ projectId }}
                    />
                  }
                >
                  Finish Getting Started
                </Button>
              }
            />
          </>
        ) : (
          <PlanView projectId={projectId} />
        )}
      </div>
    </div>
  );
}

function PlanView({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const planQuery = useQuery(actionPlanQueryOptions(projectId));
  const doneQuery = useQuery(actionPlanDoneQueryOptions(projectId));
  const update = useRefresh([actionPlanQueryKey(projectId)]);
  const pdf = usePrintDocument(() =>
    planQuery.data ? <ActionPlanPdf plan={planQuery.data} /> : null,
  );
  // Share opens the Reports Share dialog on the plan's report, written from
  // the latest plan when the dialog opens.
  const [shareReportId, setShareReportId] = useState<string | null>(null);
  const shareReport = useQuery({
    queryKey: reportQueryKey(projectId, shareReportId ?? ""),
    queryFn: () =>
      getReport({ data: { projectId, reportId: shareReportId ?? "" } }),
    enabled: shareReportId !== null,
  });
  const prepareShare = useMutation({
    mutationFn: () => prepareActionPlanShare({ data: { projectId } }),
    onSuccess: (report) => {
      queryClient.setQueryData(reportQueryKey(projectId, report.id), {
        ...report,
        createdByName: null,
        templateName: null,
      });
      setShareReportId(report.id);
    },
  });
  const setDone = useMutation({
    mutationFn: (input: { stepKey: string; done: boolean }) =>
      setActionPlanStepDone({ data: { projectId, ...input } }),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: actionPlanDoneKey(projectId),
      }),
  });

  const backLink = (
    <BackLink to="/p/$projectId/reports" params={{ projectId }}>
      Reports
    </BackLink>
  );
  if (planQuery.isPending)
    return (
      <>
        <PageHeader backLink={backLink} title="Action plan" />
        <SkeletonCard />
      </>
    );
  if (planQuery.isError)
    return (
      <>
        <PageHeader backLink={backLink} title="Action plan" />
        <QueryError
          cause={planQuery.error}
          fallback="We couldn't build your action plan."
          onRetry={() => void planQuery.refetch()}
          isRetrying={planQuery.isFetching}
        />
      </>
    );

  const plan = planQuery.data;
  // While a Done mark saves, show it already.
  const pending = setDone.isPending ? setDone.variables : undefined;
  const done = new Set(
    (doneQuery.data ?? [])
      .map((row) => row.stepKey)
      .filter((key) => key !== pending?.stepKey),
  );
  if (pending?.done) done.add(pending.stepKey);
  const nextStep = plan.steps.findIndex((step) => !done.has(step.key));

  return (
    <>
      <PageHeader
        backLink={backLink}
        title={`Action plan for ${plan.business.name}`}
        description={[plan.business.domain, `Made ${formatDay(plan.savedAt)}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <Button
              variant="outline"
              pending={update.isPending}
              onClick={() => update.mutate()}
            >
              Update plan
            </Button>
            <Button variant="outline" onClick={pdf.print}>
              Download PDF
            </Button>
            <Button
              variant="outline"
              pending={prepareShare.isPending}
              onClick={() => prepareShare.mutate()}
            >
              Share
            </Button>
            {nextStep >= 0 ? (
              <Button
                nativeButton={false}
                render={<a href={`#step-${nextStep + 1}`} />}
              >
                {nextStep === 0 ? "Start step 1" : `Go to step ${nextStep + 1}`}
              </Button>
            ) : null}
          </>
        }
      />
      {shareReportId && shareReport.data ? (
        <ShareReportModal
          report={shareReport.data}
          onClose={() => setShareReportId(null)}
        />
      ) : null}
      {update.isError ? (
        <QueryError
          cause={update.error}
          fallback="We couldn't update your plan. It still shows the one from before."
          variant="inline"
        />
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <GoalCard projectId={projectId} plan={plan} />
          {plan.standing.length ? <StandingCard plan={plan} /> : null}
          {plan.steps.length ? (
            <div className="space-y-1 pt-3">
              <h2 className="text-xl font-medium">Do these first</h2>
              <p className="text-sm text-muted-foreground">
                In order. Each step says why it matters for your business and
                where to see it working.
              </p>
            </div>
          ) : null}
          {plan.steps.map((step, index) => (
            <StepCard
              key={step.key}
              projectId={projectId}
              step={step}
              number={index + 1}
              done={done.has(step.key)}
              onDone={(next) =>
                setDone.mutate({ stepKey: step.key, done: next })
              }
            />
          ))}
          {plan.later.length ? (
            <LaterCard projectId={projectId} plan={plan} />
          ) : null}
        </div>
        <PlanAside plan={plan} done={done} />
      </div>
      {pdf.portal}
    </>
  );
}

function GoalCard({
  projectId,
  plan,
}: {
  projectId: string;
  plan: ActionPlan;
}) {
  const { business } = plan;
  const rows: [string, ReactNode][] = [
    [
      "Your goal",
      business.goals.length ? (
        <span key="goals" className="whitespace-pre-line">
          {business.goals.join("\n")}
        </span>
      ) : null,
    ],
    ["Where you work", business.area],
    ["What you sell", business.sells || null],
    ["What sets you apart", business.apart || null],
    [
      "Who you compete with",
      business.competitors.length ? business.competitors.join(" · ") : null,
    ],
  ];
  return (
    <CardShell title="What this plan is for" sam="Action plan goal">
      <div className="space-y-4">
        <p className="max-w-[64ch] text-base leading-relaxed">{plan.summary}</p>
        <dl>
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div
                key={label}
                className="grid gap-x-6 gap-y-1 border-t border-border py-3 sm:grid-cols-[minmax(140px,200px)_1fr]"
              >
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="line-clamp-4 text-sm">{value}</dd>
              </div>
            ))}
        </dl>
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          From your answers in Getting Started
          {plan.contextUpdatedAt
            ? ` on ${formatDay(plan.contextUpdatedAt)}`
            : ""}
          .{" "}
          <Link
            to="/p/$projectId/context"
            params={{ projectId }}
            className="text-foreground underline underline-offset-4"
          >
            Edit in Context
          </Link>
        </p>
      </div>
    </CardShell>
  );
}

const NUMBER_WORDS = ["", "one", "two", "three", "four", "five"];

/** "next to your three competitors", for the line that opens the card. */
function nextToCompetitors(count: number) {
  if (count === 0) return "";
  if (count === 1) return ", next to your competitor";
  return `, next to your ${NUMBER_WORDS[count] ?? count} competitors`;
}

function StandingCard({ plan }: { plan: ActionPlan }) {
  return (
    <CardShell title="Where you stand today" sam="Action plan: where you stand">
      <p className="mb-3 text-sm text-muted-foreground">
        Your starting point
        {nextToCompetitors(plan.business.competitors.length)}. This is where the
        plan begins, not a score.
      </p>
      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {STATUS_LEGEND.map((status) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <StatusDot status={status} />
            {STATUS[status].label}
          </span>
        ))}
      </p>
      <table className="w-full border-collapse text-sm">
        <tbody>
          {plan.standing.map((row) => (
            <tr key={row.key}>
              <th
                scope="row"
                className="w-44 border-t border-border py-3.5 pr-4 text-left align-top font-medium"
              >
                <span className="inline-flex items-center gap-2">
                  <StatusDot status={row.status} />
                  {row.label}
                </span>
                <span className="sr-only">, {STATUS[row.status].label}</span>
              </th>
              <td className="border-t border-border py-3.5 align-top leading-relaxed text-muted-foreground">
                <Rich text={row.text} />
                <span className="mt-1 block text-xs">{row.source}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </CardShell>
  );
}

function StepCard({
  projectId,
  step,
  number,
  done,
  onDone,
}: {
  projectId: string;
  step: ActionPlanStep;
  number: number;
  done: boolean;
  onDone: (done: boolean) => void;
}) {
  // Its own hook, so "Have SAM…" can ask this step's question.
  const card = `Action plan step ${number}: ${step.title}`;
  const analyze = useAnalyzeWithSam(card);
  const parts: [string, string][] = [
    ["Why", step.why],
    ["What it should change", step.change],
    ["Who does it", step.who],
  ];
  return (
    <section id={`step-${number}`} className="scroll-mt-6">
      <CardShell
        title={step.title}
        icon={
          <span
            aria-hidden
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-full border text-sm font-medium",
              done
                ? "border-success text-success"
                : "border-primary text-primary",
            )}
          >
            {number}
          </span>
        }
        action={analyze.button}
      >
        {analyze.insight}
        <div className="flex flex-col gap-3.5 sm:pl-10">
          {parts.map(([heading, text]) => (
            <div key={heading}>
              <h3 className="mb-1 text-xs font-medium text-muted-foreground">
                {heading}
              </h3>
              <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
                <Rich text={text} />
              </p>
            </div>
          ))}
          {step.detail ? (
            <p className="text-sm text-muted-foreground">{step.detail}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <ToolLink projectId={projectId} tool={step.link.tool}>
              {step.link.label}
            </ToolLink>
            <Button
              variant="outline"
              onClick={() => analyze.ask(card, step.ask)}
            >
              Have SAM help
            </Button>
            <span className="flex-1" />
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={done} onCheckedChange={onDone} />
              Done
            </label>
          </div>
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            Track it on your dashboard:{" "}
            <span className="text-foreground">{step.track}</span> · From{" "}
            {step.source}
            {step.reference ? (
              <>
                {" · "}
                <a
                  href={step.reference.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4"
                >
                  {step.reference.label}
                </a>
              </>
            ) : null}
          </p>
        </div>
      </CardShell>
    </section>
  );
}

function LaterCard({
  projectId,
  plan,
}: {
  projectId: string;
  plan: ActionPlan;
}) {
  return (
    <CardShell
      title="These can wait"
      meta="Worth doing, but they matter less than the steps above."
      sam="Action plan: what can wait"
    >
      <ul>
        {plan.later.map((item) => (
          <li
            key={item.key}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3"
          >
            <div className="min-w-0 flex-1 basis-64">
              <p className="text-sm font-medium">{item.title}</p>
              <p className="text-sm text-muted-foreground">{item.text}</p>
            </div>
            <Link
              to={TOOL_ROUTES[item.link.tool]}
              params={{ projectId }}
              className="text-sm text-primary underline-offset-4 hover:underline"
            >
              {item.link.label}
            </Link>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}

function PlanAside({ plan, done }: { plan: ActionPlan; done: Set<string> }) {
  const doneCount = plan.steps.filter((step) => done.has(step.key)).length;
  return (
    <aside
      aria-label="Plan at a glance"
      className="flex flex-col gap-5 lg:sticky lg:top-6 lg:w-80 lg:shrink-0"
    >
      {plan.steps.length ? (
        <nav aria-label="Steps" className="rounded-xl border border-border p-5">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="font-medium">The plan</h2>
            <span className="text-xs text-muted-foreground">
              {doneCount} of {plan.steps.length} done
            </span>
          </div>
          <ol className="space-y-1">
            {plan.steps.map((step, index) => (
              <li key={step.key}>
                <a
                  href={`#step-${index + 1}`}
                  className={cn(
                    "flex gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-foreground/5",
                    done.has(step.key) && "text-muted-foreground line-through",
                  )}
                >
                  <span className="text-muted-foreground">{index + 1}.</span>
                  <span>{step.title}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="rounded-xl border border-border p-5 text-sm">
        <h2 className="mb-3 font-medium">Built from</h2>
        <div className="space-y-2">
          {plan.sources.map((source) => (
            <p key={source.label} className="flex justify-between gap-3">
              <span>{source.label}</span>
              <span className="text-right text-muted-foreground">
                {source.detail}
              </span>
            </p>
          ))}
        </div>
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          The plan changes when you run these tools again and press Update plan.
        </p>
      </div>
    </aside>
  );
}
