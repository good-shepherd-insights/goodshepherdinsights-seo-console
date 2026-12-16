import {
  refreshHeaders,
  SavedRefresh,
  savedLabel,
} from "@/client/components/SavedResult";
import { GoogleSearchConsoleLogo } from "@/client/features/integrations/GoogleProductLogos";
import { ArrowUpRight, Globe, LoaderCircle, ScanSearch } from "lucide-react";
import { CardShell } from "@/client/components/CardShell";
import { Progress } from "@/client/components/ui/progress";
import { Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Check } from "lucide-react";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { SeverityBadge } from "@/client/features/audit/shared";
import { AUDIT_ISSUE_TYPES } from "@/shared/audit-issues";

import {
  formatCount,
  formatCtr,
  formatPosition,
} from "@/client/features/search-performance/SearchPerformanceColumns";
import { getSearchPerformanceReport } from "@/serverFunctions/searchPerformance";
import { DateRangeSelect } from "@/client/features/search-performance/SearchPerformanceSelects";
import {
  cardTableClass,
  formatRunDay,
  gscPropertyLabel,
  LastRunLine,
  moreDetailsClass,
  openToolClass,
  ToolNotRun,
} from "@/client/features/dashboard/cardParts";
import {
  MetricRow,
  MetricsSkeleton,
  TrendChart,
} from "@/client/features/dashboard/DashboardMetrics";
import { percentChange } from "@/client/components/MetricsTable";
import type { ChartConfig } from "@/client/components/ui/chart";
import type { SearchPerformanceDateRange } from "@/types/schemas/search-performance";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import type { DashboardAuditSummary } from "@/server/features/dashboard/services/DashboardService";
import { AuditStatus } from "@/shared/audit-status";

// Plain string-keyed view of the registry: issue types from the DB are not
// statically guaranteed to be registry keys.
const issueTitles: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(AUDIT_ISSUE_TYPES).map(([key, value]) => [key, value.title]),
);

const gscChartConfig = {
  clicks: { label: "Clicks", color: "var(--chart-1)" },
  impressions: { label: "Impressions", color: "var(--chart-2)" },
} satisfies ChartConfig;

export function GscCard({
  projectId,
  connected,
  siteUrl,
}: {
  projectId: string;
  connected: boolean;
  siteUrl: string | null;
}) {
  const [dateRange, setDateRange] =
    useState<SearchPerformanceDateRange>("last_28_days");
  const reportQuery = useQuery({
    queryKey: ["dashboardGscReport", projectId, siteUrl, dateRange],
    queryFn: (ctx) =>
      getSearchPerformanceReport({
        headers: refreshHeaders(ctx),
        data: { projectId, dateRange },
      }),
    enabled: connected,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
  const report = reportQuery.data;

  // Not connected (or a dead grant discovered by the report call): the
  // connection card sells and runs the whole flow itself.
  if (!connected || (report && !report.connected)) {
    return (
      <div id="connect-gsc">
        <GoogleConnectionCard provider="gsc" projectId={projectId} prominent />
      </div>
    );
  }

  return (
    <CardShell
      title="GSC"
      sam="GSC"
      icon={<GoogleSearchConsoleLogo className="size-5" />}
      titleInfo={
        <DateRangeSelect
          value={dateRange}
          onChange={setDateRange}
          triggerClassName="border-transparent bg-transparent pl-2 pr-1.5 font-normal text-muted-foreground hover:bg-foreground/5"
        />
      }
      meta={[
        siteUrl ? gscPropertyLabel(siteUrl) : null,
        report?.connected ? savedLabel(report.savedAt) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      action={
        <>
          {report?.connected ? (
            <SavedRefresh
              queryKeys={[["dashboardGscReport", projectId]]}
              compact
            />
          ) : null}
          <Link
            to="/p/$projectId/search-performance"
            params={{ projectId }}
            search={{ range: dateRange }}
            className={openToolClass}
            aria-label="Open Search Insights"
            title="Open Search Insights"
          >
            <ArrowUpRight />
          </Link>
        </>
      }
    >
      {reportQuery.isError ? (
        <p className="text-sm text-muted-foreground">
          Couldn&rsquo;t load Search Console data. Try again shortly.
        </p>
      ) : !report ? (
        <MetricsSkeleton />
      ) : (
        <div
          className={`flex flex-1 flex-col gap-4 transition-opacity ${reportQuery.isPlaceholderData ? "opacity-50" : ""}`}
        >
          <MetricRow
            metrics={[
              {
                label: "Clicks",
                value: formatCount(report.totals.clicks),
                change: percentChange(
                  report.totals.clicks,
                  report.prevTotals.clicks,
                ),
                dotClass: "bg-chart-1",
              },
              {
                label: "Impressions",
                value: formatCount(report.totals.impressions),
                change: percentChange(
                  report.totals.impressions,
                  report.prevTotals.impressions,
                ),
                dotClass: "bg-chart-2",
              },
              {
                label: "Click-through rate",
                value: formatCtr(report.totals.ctr),
                change: null,
              },
              {
                label: "Average position",
                value: formatPosition(report.totals.position),
                change: null,
              },
            ]}
          />
          {report.totals.impressions > 0 ? (
            <TrendChart config={gscChartConfig} data={report.trend} />
          ) : (
            <p className="text-sm text-muted-foreground">
              No search data for this period yet.
            </p>
          )}
        </div>
      )}
    </CardShell>
  );
}

const siteHealthIcon = <Globe className="size-5" />;

export function AuditHealthCard({
  projectId,
  audit,
}: {
  projectId: string;
  audit: DashboardAuditSummary | null;
}) {
  const openAudit = (
    <Link
      to="/p/$projectId/audit"
      params={{ projectId }}
      search={audit ? { auditId: audit.id, tab: "overview" } : {}}
      className={openToolClass}
      aria-label="Open Site audit"
      title="Open Site audit"
    >
      <ArrowUpRight />
    </Link>
  );
  if (!audit)
    return (
      <CardShell
        title="Site health"
        sam="Site health"
        icon={siteHealthIcon}
        action={openAudit}
      >
        <ToolNotRun
          icon={ScanSearch}
          tool="Site audit"
          description="Scan your website for broken links, missing titles and pages Google can't index, and the top issues show here."
          link={<Link to="/p/$projectId/audit" params={{ projectId }} />}
        />
      </CardShell>
    );

  if (audit.status === AuditStatus.Running) {
    const isLighthouse = audit.currentPhase === "lighthouse";
    const isFinalizing = audit.currentPhase === "finalizing";
    const checked = isLighthouse
      ? audit.lighthouseCompleted + audit.lighthouseFailed
      : audit.pagesCrawled;
    const total = isLighthouse ? audit.lighthouseTotal : audit.pagesTotal;
    // A running crawl has at most a partial issue list, and an empty one is
    // not the same as a healthy site, so show progress instead.
    return (
      <CardShell
        title="Site health"
        sam="Site health"
        icon={siteHealthIcon}
        action={
          <Link
            to="/p/$projectId/audit"
            params={{ projectId }}
            search={{ auditId: audit.id }}
            className={moreDetailsClass}
          >
            View progress
          </Link>
        }
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
          <LoaderCircle className="size-7 animate-spin text-muted-foreground" />
          <h3 className="font-medium">
            {isLighthouse
              ? "Running Lighthouse checks"
              : isFinalizing
                ? "Preparing your results"
                : audit.currentPhase === "discovery"
                  ? "Finding pages to scan"
                  : "Scanning your website"}
          </h3>
          {!isFinalizing && (
            <Progress
              className="w-full max-w-xs"
              value={checked}
              max={total || 1}
              aria-label={isLighthouse ? "Lighthouse checks" : "Pages crawled"}
            />
          )}
          <p className="text-sm text-muted-foreground tabular-nums">
            {isLighthouse
              ? `${checked} of ${total} checks${audit.lighthouseFailed > 0 ? ` (${audit.lighthouseFailed} failed)` : ""}`
              : isFinalizing
                ? `${audit.pagesCrawled} pages crawled. Finishing your report.`
                : `${checked} of up to ${total} pages crawled`}
          </p>
        </div>
      </CardShell>
    );
  }

  return (
    <CardShell
      title="Site health"
      sam="Site health"
      icon={siteHealthIcon}
      action={openAudit}
    >
      <LastRunLine
        parts={[
          `Last scan ${formatRunDay(audit.startedAt)}`,
          audit.startUrl,
          audit.status === AuditStatus.Completed
            ? `${audit.pagesCrawled} pages checked`
            : null,
        ]}
      />
      {audit.status === AuditStatus.Failed && (
        <p className="mb-4 text-sm text-destructive">
          The latest scan didn’t finish. Review the results or try again.
        </p>
      )}
      {audit.status === AuditStatus.Refused && (
        <p className="mb-4 text-sm text-destructive">
          Your site refused our crawler, so the latest scan couldn’t reach any
          pages.
        </p>
      )}
      {audit.topIssues.length === 0 ? (
        audit.status === AuditStatus.Completed ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Check className="size-4 text-success" />
            No issues found — your site looks healthy.
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Run the audit again to see issues.
          </p>
        )
      ) : (
        <Table className={cardTableClass}>
          <TableHeader>
            <TableRow>
              <TableHead>Issue</TableHead>
              <TableHead>Severity</TableHead>
              <TableHead className="text-right">Pages affected</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audit.topIssues.map((issue) => (
              <TableRow key={issue.issueType}>
                <TableCell>
                  {issueTitles[issue.issueType] ?? issue.issueType}
                </TableCell>
                <TableCell>
                  <SeverityBadge severity={issue.severity}>
                    {issue.severity === "critical"
                      ? "Critical"
                      : issue.severity === "warning"
                        ? "Warning"
                        : "Info"}
                  </SeverityBadge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {issue.count}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </CardShell>
  );
}
