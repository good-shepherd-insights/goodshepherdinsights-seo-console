import {
  refreshHeaders,
  SavedRefresh,
  savedLabel,
} from "@/client/components/SavedResult";
import { ArrowUpRight } from "lucide-react";
import { CardShell } from "@/client/components/CardShell";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { openToolClass } from "@/client/features/dashboard/cardParts";
import {
  MetricRow,
  MetricsSkeleton,
  TrendChart,
} from "@/client/features/dashboard/DashboardMetrics";
import { percentChange } from "@/client/components/MetricsTable";
import { Ga4ConnectCard } from "@/client/features/dashboard/Ga4ConnectCard";
import {
  formatCount,
  formatCtr,
} from "@/client/features/search-performance/SearchPerformanceColumns";
import { GoogleAnalyticsLogo } from "@/client/features/integrations/GoogleProductLogos";
import { getGa4DashboardReport } from "@/serverFunctions/ga4";
import type { ChartConfig } from "@/client/components/ui/chart";

const sessionsChartConfig = {
  sessions: { label: "Sessions", color: "var(--chart-1)" },
} satisfies ChartConfig;

function statValue(
  value: number | null,
  format: (value: number) => string,
): string {
  return value === null ? "—" : format(value);
}

export function Ga4Card({
  projectId,
  connected,
  propertyName,
}: {
  projectId: string;
  connected: boolean;
  /** The connected GA4 property, shown in the meta line. */
  propertyName: string | null;
}) {
  const reportQuery = useQuery({
    queryKey: ["dashboardGa4Report", projectId],
    queryFn: (ctx) =>
      getGa4DashboardReport({
        headers: refreshHeaders(ctx),
        data: { projectId },
      }),
    enabled: connected,
  });
  const report = reportQuery.data;

  // Not connected (or a dead grant discovered by the report call): the
  // connection card sells and runs the whole flow itself.
  if (!connected || (report && !report.connected)) {
    return <Ga4ConnectCard projectId={projectId} connected={connected} />;
  }

  // The empty state covers null sessions (no report row) and 0: a zero-session
  // period would otherwise render an all-zero flatline chart in an empty box.
  return (
    <CardShell
      title="Google Analytics"
      sam="Google Analytics"
      icon={<GoogleAnalyticsLogo className="size-5" />}
      meta={[
        "Organic search",
        "Last 28 days",
        propertyName,
        report?.connected ? savedLabel(report.savedAt) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      action={
        <>
          {report?.connected ? (
            <SavedRefresh
              queryKeys={[["dashboardGa4Report", projectId]]}
              compact
            />
          ) : null}
          <Link
            to="/p/$projectId/settings"
            params={{ projectId }}
            hash="google-analytics"
            className={openToolClass}
            aria-label="Manage Google Analytics"
            title="Manage Google Analytics"
          >
            <ArrowUpRight />
          </Link>
        </>
      }
    >
      {reportQuery.isError ? (
        <p className="text-sm text-muted-foreground">
          Couldn&rsquo;t load Google Analytics data. Try again shortly.
        </p>
      ) : !report ? (
        <MetricsSkeleton />
      ) : !report.totals.sessions ? (
        <p className="text-sm text-muted-foreground">
          No organic search traffic recorded in the last 28 days yet.
        </p>
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          <MetricRow
            metrics={[
              {
                label: "Sessions",
                value: statValue(report.totals.sessions, formatCount),
                change: percentChange(
                  report.totals.sessions,
                  report.prevTotals.sessions,
                ),
                dotClass: "bg-chart-1",
              },
              {
                label: "Active users",
                value: statValue(report.totals.activeUsers, formatCount),
                change: percentChange(
                  report.totals.activeUsers,
                  report.prevTotals.activeUsers,
                ),
              },
              {
                label: "Engagement rate",
                value: statValue(report.totals.engagementRate, formatCtr),
                change: null,
              },
              {
                label: "Key events",
                value: statValue(report.totals.keyEvents, formatCount),
                change: percentChange(
                  report.totals.keyEvents,
                  report.prevTotals.keyEvents,
                ),
              },
            ]}
          />
          <TrendChart config={sessionsChartConfig} data={report.trend} />
        </div>
      )}
    </CardShell>
  );
}
