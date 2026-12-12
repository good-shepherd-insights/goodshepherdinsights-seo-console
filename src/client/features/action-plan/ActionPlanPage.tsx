/* eslint-disable max-lines -- page-only orchestration stays colocated */
import { Fragment, useState, type ReactNode } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  Check,
  Download,
  ListChecks,
  MoreHorizontal,
  RefreshCw,
  Share2,
  Sparkles,
} from "lucide-react";
import { cn } from "cn";
import { CardShell } from "@/client/components/CardShell";
import { EmptyState } from "@/client/components/EmptyState";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { QueryError } from "@/client/components/QueryState";
import { refreshHeaders, useRefresh } from "@/client/components/SavedResult";
import { SkeletonCard } from "@/client/components/SkeletonPresets";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu";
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
      variant="ghost"
      className="h-11 px-3"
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

  const doneCount = plan.steps.filter((step) => done.has(step.key)).length;
  const sources = new Intl.ListFormat("en-US").format(
    plan.sources.map((source) => source.label.replace(/^Your /, "your ")),
  );

  return (
    <>
      <div className="border-b border-border pb-8">
        <PageHeader
          backLink={backLink}
          title="Action plan"
          description={
            <>
              <p className="mt-2 max-w-[44rem] text-lg leading-7 text-foreground">
                {plan.summary}
              </p>
              <p className="mt-2 max-w-[44rem]">
                Made {formatDay(plan.savedAt)}
                {plan.business.domain ? ` for ${plan.business.domain}` : ""}
                {plan.sources.length ? ` from ${sources}` : ""}.
              </p>
            </>
          }
          actions={
            <>
              <Button
                variant="outline"
                className="h-11"
                pending={prepareShare.isPending}
                onClick={() => prepareShare.mutate()}
              >
                <Share2 aria-hidden />
                Share plan
              </Button>
              {nextStep >= 0 ? (
                <Button
                  className="h-11 font-semibold"
                  nativeButton={false}
                  render={<a href={`#step-${nextStep + 1}`} />}
                >
                  {nextStep === 0
                    ? "Start step 1"
                    : `Go to step ${nextStep + 1}`}
                  <ArrowDown aria-hidden />
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-11"
                      aria-label="More plan actions"
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-68">
                  <DropdownMenuItem
                    className="min-h-11 gap-3 px-3"
                    disabled={update.isPending}
                    onClick={() => update.mutate()}
                  >
                    <RefreshCw aria-hidden />
                    {update.isPending ? "Updating plan" : "Update plan"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11 gap-3 px-3"
                    onClick={pdf.print}
                  >
                    <Download aria-hidden />
                    Download PDF
                  </DropdownMenuItem>
                  <p className="mt-1.5 border-t border-border px-3 pt-2 pb-1.5 text-xs text-muted-foreground">
                    The plan changes when you run these tools again and press
                    Update plan.
                  </p>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      </div>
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

      <div className="grid items-start gap-12 pt-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {plan.steps.length ? (
            <>
              <div className="mb-2 flex items-center gap-4">
                <div aria-hidden className="flex w-40 gap-1">
                  {plan.steps.map((step) => (
                    <span
                      key={step.key}
                      className={cn(
                        "h-1.5 flex-1 rounded-full",
                        done.has(step.key) ? "bg-success" : "bg-muted",
                      )}
                    />
                  ))}
                </div>
                <span className="text-sm text-muted-foreground">
                  {doneCount} of {plan.steps.length} done
                </span>
              </div>
              <ol className="flex flex-col gap-4">
                {plan.steps.map((step, index) => (
                  <StepCard
                    key={step.key}
                    projectId={projectId}
                    step={step}
                    number={index + 1}
                    current={index === nextStep}
                    done={done.has(step.key)}
                    onDone={(next) =>
                      setDone.mutate({ stepKey: step.key, done: next })
                    }
                  />
                ))}
              </ol>
            </>
          ) : null}
          {plan.later.length ? (
            <LaterCard projectId={projectId} plan={plan} />
          ) : null}
        </div>
        <aside aria-label="Plan at a glance" className="flex flex-col gap-8">
          {plan.standing.length ? <Standing plan={plan} /> : null}
          <Goal projectId={projectId} plan={plan} />
        </aside>
      </div>
      {pdf.portal}
    </>
  );
}

function Goal({ projectId, plan }: { projectId: string; plan: ActionPlan }) {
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
  ];
  return (
    <section className="text-sm">
      <h2 className="mb-2 text-base font-medium">What the plan is for</h2>
      <dl className="grid grid-cols-[8.5rem_1fr]">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <Fragment key={label}>
              <dt className="border-t border-border py-2.5 text-muted-foreground">
                {label}
              </dt>
              <dd className="border-t border-border py-2.5">{value}</dd>
            </Fragment>
          ))}
      </dl>
      <Link
        to="/p/$projectId/context"
        params={{ projectId }}
        className="inline-flex min-h-11 items-center underline underline-offset-4"
      >
        Edit in Context
      </Link>
    </section>
  );
}

function Standing({ plan }: { plan: ActionPlan }) {
  // Only the colours the rows use; "room" and "opportunity" share one label.
  const legend = STATUS_LEGEND.filter((status) =>
    plan.standing.some(
      (row) => STATUS[row.status].label === STATUS[status].label,
    ),
  );
  return (
    <section>
      <h2 className="mb-1 text-base font-medium">Where you stand today</h2>
      <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {legend.map((status) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <StatusDot status={status} />
            {STATUS[status].label}
          </span>
        ))}
      </p>
      <ul>
        {plan.standing.map((row) => (
          <li
            key={row.key}
            className="border-t border-border py-3.5 text-sm leading-[1.375rem]"
          >
            <h3 className="flex items-center gap-2 font-medium">
              <StatusDot status={row.status} />
              {row.label}
              <span className="sr-only">, {STATUS[row.status].label}</span>
            </h3>
            <p className="mt-1 text-muted-foreground">
              <Rich text={row.text} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{row.source}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Let SAM draft the changes", from who does the step; plain help otherwise. */
function samLabel(who: string) {
  const ahead = /SAM (draft|write)s the (\w+)/.exec(who);
  if (ahead) return `Let SAM ${ahead[1]} the ${ahead[2]}`;
  const behind = /(\w+) SAM (draft|write)s/.exec(who);
  if (behind) return `Let SAM ${behind[2]} the ${behind[1]}`;
  return "Have SAM help";
}

function StepCard({
  projectId,
  step,
  number,
  current,
  done,
  onDone,
}: {
  projectId: string;
  step: ActionPlanStep;
  number: number;
  current: boolean;
  done: boolean;
  onDone: (done: boolean) => void;
}) {
  // Its own hook, so the SAM button can ask this step's question.
  const card = `Action plan step ${number}: ${step.title}`;
  const analyze = useAnalyzeWithSam(card);
  const doneBox = (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 px-2 text-[0.9375rem]">
      <Checkbox
        className="size-5 data-checked:border-success data-checked:bg-success dark:data-checked:bg-success"
        checked={done}
        onCheckedChange={onDone}
      />
      Done
    </label>
  );
  if (done)
    return (
      <li
        id={`step-${number}`}
        className="flex scroll-mt-6 items-center gap-5 rounded-xl bg-card px-7 py-5"
      >
        <span
          aria-hidden
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-success text-primary-foreground"
        >
          <Check className="size-5" strokeWidth={3} />
        </span>
        <h2 className="min-w-0 flex-1 text-lg text-muted-foreground">
          {step.title}
        </h2>
        {doneBox}
      </li>
    );
  return (
    <li
      id={`step-${number}`}
      data-sam-card={card}
      className="grid scroll-mt-6 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-5 rounded-xl bg-card p-5 sm:p-7"
    >
      <span
        aria-hidden
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-full border-[1.5px] font-semibold tabular-nums",
          current
            ? "border-primary text-primary"
            : "border-input text-muted-foreground",
        )}
      >
        {number}
      </span>
      <div className="min-w-0">
        <h2 className="pt-1 text-[1.375rem] leading-[1.875rem] font-medium tracking-[-0.01em]">
          {step.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{step.who}</p>
        <p className="mt-4 max-w-[40rem] text-base leading-[1.625rem] text-foreground/88">
          <Rich text={step.why} />
        </p>
        <p className="mt-3 max-w-[40rem] text-[0.9375rem] leading-6 text-muted-foreground">
          <Rich text={step.change} />
        </p>
        {step.detail ? (
          <p className="mt-3 text-sm text-muted-foreground">{step.detail}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="h-12 gap-2 border-primary bg-primary/14 px-5 font-semibold text-primary hover:bg-primary/20 hover:text-primary dark:border-primary dark:bg-primary/14 dark:hover:bg-primary/20"
            onClick={() => analyze.ask(card, step.ask)}
          >
            <Sparkles className="size-[18px]" aria-hidden />
            {samLabel(step.who)}
          </Button>
          <ToolLink projectId={projectId} tool={step.link.tool}>
            {step.link.label}
          </ToolLink>
          <span className="flex-1" />
          {doneBox}
        </div>
        {analyze.insight ? <div className="mt-4">{analyze.insight}</div> : null}
        <p className="mt-5 border-t border-border pt-4 text-[0.8125rem] text-muted-foreground">
          Track it on your dashboard:{" "}
          <span className="font-medium text-foreground">{step.track}</span> ·
          From {step.source}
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
    </li>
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
