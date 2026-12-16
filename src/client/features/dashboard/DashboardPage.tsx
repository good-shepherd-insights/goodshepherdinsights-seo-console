import { AuditStatus } from "@/shared/audit-status";
import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { GetStartedPanel } from "@/client/design/get-started/GetStartedPanel";
import { useSetupProgress } from "@/client/design/get-started/useSetupProgress";
import { useProjectAnswersPending } from "@/client/design/dashboard/useProjectAnswers";
import { DashboardNewQueries } from "./DashboardNewQueries";
import { OverviewCardGrid, type OverviewCard } from "./OverviewCardGrid";
import {
  BacklinksCard,
  CompetitorsCard,
  DomainOverviewCard,
  KeywordResearchCard,
} from "./ToolRunCards";
import {
  LocalSeoCard,
  RankTrackingCard,
  SavedKeywordsCard,
} from "./TrackingCards";
import { PageHeader } from "@/client/components/PageHeader";
import { useQuery } from "@tanstack/react-query";
import { ActionPlanStrip } from "@/client/features/action-plan/ActionPlanStrip";
import {
  AuditHealthCard,
  GscCard,
} from "@/client/features/dashboard/DashboardCards";
import { Ga4Card } from "@/client/features/dashboard/Ga4Card";
import { DashboardAnalyses } from "@/client/features/analyses/DashboardAnalyses";
import { WorkspaceMergeBanner } from "@/client/features/dashboard/WorkspaceMergeBanner";
import { QueryError } from "@/client/components/QueryState";
import {
  getDashboardActivation,
  getDashboardOverview,
  getDashboardToolRuns,
} from "@/serverFunctions/dashboard";
import { Skeleton } from "@/client/components/ui/skeleton";

export function DashboardPage({ projectId }: { projectId: string }) {
  const activationQuery = useQuery({
    queryKey: ["dashboardActivation", projectId],
    queryFn: () => getDashboardActivation({ data: { projectId } }),
    // Setup steps complete from research pages and agents, so recheck on
    // every return to the dashboard.
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  const overviewQuery = useQuery({
    queryKey: ["dashboardOverview", projectId],
    queryFn: () => getDashboardOverview({ data: { projectId } }),
    refetchInterval: (query) =>
      query.state.data?.audit?.status === AuditStatus.Running ? 3000 : false,
  });

  const toolRunsQuery = useQuery({
    queryKey: ["dashboardToolRuns", projectId],
    queryFn: () => getDashboardToolRuns({ data: { projectId } }),
    // Tools run on their own pages: show their latest result on every return.
    refetchOnMount: "always",
  });

  const answersPending = useProjectAnswersPending(projectId);
  const setup = useSetupProgress(projectId);
  const setupLoaded = setup.loaded;
  const setupOpen = setup.loaded && Boolean(setup.nextOpen);
  const activation = activationQuery.data;
  const overview = overviewQuery.data;

  if (activationQuery.isError && !activation) {
    return (
      <div className="px-4 py-4 md:px-6 md:py-6">
        <QueryError
          error={activationQuery.error}
          fallback="Failed to load dashboard"
          onRetry={() => void activationQuery.refetch()}
          isRetrying={activationQuery.isFetching}
        />
      </div>
    );
  }

  // Wait for the overview too: rendering cards from `overview === undefined`
  // flashes their empty states once the real data lands. An overview error
  // falls through so the page still loads, with the error in place of the
  // audit card.
  if (
    !activation ||
    overviewQuery.isPending ||
    toolRunsQuery.isPending ||
    answersPending
  ) {
    return <DashboardSkeleton />;
  }

  const gscConnected = activation.gsc.connected;
  const ga4Connected = activation.ga4.connected;
  const runs = toolRunsQuery.data;

  // Every card shows its tool's latest stored result; none runs a tool here.
  const cards: OverviewCard[] = [
    {
      key: "keywordResearch",
      node: (
        <KeywordResearchCard
          projectId={projectId}
          run={runs?.keywordResearch ?? null}
        />
      ),
    },
    {
      key: "domainOverview",
      node: (
        <DomainOverviewCard
          projectId={projectId}
          run={runs?.domainOverview ?? null}
        />
      ),
    },
    {
      key: "competitors",
      node: (
        <CompetitorsCard
          projectId={projectId}
          competitors={runs?.competitors ?? []}
        />
      ),
    },
    { key: "rankTracking", node: <RankTrackingCard projectId={projectId} /> },
    { key: "localSeo", node: <LocalSeoCard projectId={projectId} /> },
    {
      key: "backlinks",
      node: (
        <BacklinksCard projectId={projectId} run={runs?.backlinks ?? null} />
      ),
    },
    ...(overview
      ? [
          {
            key: "audit" as const,
            node: (
              <AuditHealthCard projectId={projectId} audit={overview.audit} />
            ),
          },
        ]
      : []),
    {
      key: "gsc",
      node: (
        <GscCard
          projectId={projectId}
          connected={gscConnected}
          siteUrl={activation.gsc.siteUrl}
        />
      ),
    },
    ...(ga4Connected || !activation.ga4.cardDismissedAt
      ? [
          {
            key: "ga4" as const,
            node: (
              <Ga4Card
                projectId={projectId}
                connected={ga4Connected}
                propertyName={activation.ga4.propertyDisplayName}
              />
            ),
          },
        ]
      : []),
    ...(gscConnected
      ? [
          {
            key: "newQueries" as const,
            node: (
              <DashboardNewQueries
                projectId={projectId}
                connected={gscConnected}
                siteUrl={activation.gsc.siteUrl}
              />
            ),
          },
        ]
      : []),
    { key: "savedKeywords", node: <SavedKeywordsCard projectId={projectId} /> },
  ];
  return (
    <div className="px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-5">
        <PageHeader
          title={activation.domain || "Dashboard"}
          description="Search visibility, links and site health in one place."
          sam="Dashboard"
          actions={
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link to="/p/$projectId/settings" params={{ projectId }} />
              }
            >
              <Settings />
              Project settings
            </Button>
          }
        />

        {/* One banner at most: Get started while it's unfinished, then the
            Action plan it unlocks. */}
        {setupOpen ? (
          <GetStartedPanel projectId={projectId} />
        ) : setupLoaded ? (
          <ActionPlanStrip projectId={projectId} setup={setup} />
        ) : null}

        <WorkspaceMergeBanner />

        {activationQuery.isError ? (
          <QueryError
            error={activationQuery.error}
            fallback="Failed to refresh dashboard"
            onRetry={() => void activationQuery.refetch()}
            isRetrying={activationQuery.isFetching}
          />
        ) : null}

        {overviewQuery.isError ? (
          <QueryError
            error={overviewQuery.error}
            fallback="Failed to load site health"
            onRetry={() => void overviewQuery.refetch()}
            isRetrying={overviewQuery.isFetching}
          />
        ) : null}

        {toolRunsQuery.isError ? (
          <QueryError
            error={toolRunsQuery.error}
            fallback="Failed to load your latest results"
            onRetry={() => void toolRunsQuery.refetch()}
            isRetrying={toolRunsQuery.isFetching}
          />
        ) : null}

        <p className="text-sm text-muted-foreground">
          Each card shows the latest results from the last time you used that
          tool. Nothing runs on its own. Drag a card by its handle to arrange
          your dashboard.
        </p>

        <OverviewCardGrid projectId={projectId} cards={cards} />

        <DashboardAnalyses
          projectId={projectId}
          gscSiteUrl={activation.gsc.siteUrl}
        />
      </div>
    </div>
  );
}

/** The dashboard before its data arrives; the landing redirect shows it too. */
export function DashboardSkeleton() {
  return (
    <div className="px-4 py-4 md:px-6 md:py-6" aria-busy>
      <div className="mx-auto flex max-w-7xl flex-col gap-5">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-36" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
          <Skeleton className="h-52" />
          <Skeleton className="h-52" />
        </div>
      </div>
    </div>
  );
}
