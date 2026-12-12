/* eslint-disable max-lines -- the dashboard's tracking cards stay together */
import { Link } from "@tanstack/react-router";
import { areaLabel } from "@/client/features/keywords/page/KeywordAreaField";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Bookmark, MapPin, TrendingUp } from "lucide-react";
import { sortBy } from "remeda";
import { cn } from "cn";
import { CardShell } from "@/client/components/CardShell";
import { EmptyState } from "@/client/components/EmptyState";
import { QueryState } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import {
  formatCompactNumber,
  formatNumber,
} from "@/client/features/keywords/utils";
import {
  cardTableClass,
  formatRunDay,
  formatRunTime,
  LastRunLine,
  openToolClass,
  ToolNotRun,
} from "@/client/features/dashboard/cardParts";
import { distanceUnitQueryOptions } from "@/client/features/settings/distanceUnitQueries";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";
import { formatDistance } from "@/shared/distance-unit";
import { LOCATIONS } from "@/shared/keyword-locations";
import { LocalPointStatus } from "@/shared/local-seo";
import {
  getLatestRankResults,
  getRankTrackingConfigSummaries,
} from "@/serverFunctions/rank-tracking";
import { getDashboardLocalSeo } from "@/serverFunctions/dashboard";
import { getSavedKeywords } from "@/serverFunctions/keywords";

const numberCell = "text-right tabular-nums";

// The rank buckets the Local SEO grid uses, so both cards read the same.
const RANK_BUCKETS = [
  { label: "Top 3", className: "bg-green-600", max: 3 },
  { label: "4–10", className: "bg-amber-600", max: 10 },
  { label: "11–20", className: "bg-red-600", max: 20 },
  { label: "Not in top 20", className: "bg-muted-foreground/40", max: null },
] as const;

function bucketOf(rank: number | null) {
  return (
    RANK_BUCKETS.find(
      (bucket) => rank != null && bucket.max != null && rank <= bucket.max,
    ) ?? RANK_BUCKETS[3]
  );
}

const DEVICE_LABELS = {
  both: "Desktop + Mobile",
  desktop: "Desktop",
  mobile: "Mobile",
} as const;

export function RankTrackingCard({ projectId }: { projectId: string }) {
  const configsQuery = useQuery({
    queryKey: ["rankTrackingConfigSummaries", projectId],
    queryFn: () => getRankTrackingConfigSummaries({ data: { projectId } }),
  });
  // The domain checked most recently is the latest result.
  const config = sortBy(
    (configsQuery.data ?? []).filter((candidate) => candidate.lastCheckedAt),
    [(candidate) => candidate.lastCheckedAt ?? "", "desc"],
  )[0];
  const resultsQuery = useQuery({
    queryKey: ["rankTrackingResults", projectId, config?.id, "7d"],
    queryFn: () =>
      getLatestRankResults({
        data: { projectId, configId: config.id, comparePeriod: "7d" },
      }),
    enabled: Boolean(config),
  });
  return (
    <CardShell
      title="Rank tracking"
      sam="Rank tracking"
      icon={<TrendingUp className="size-5" />}
      action={
        config ? (
          <Link
            to="/p/$projectId/rank-tracking/$configId"
            params={{ projectId, configId: config.id }}
            className={openToolClass}
            aria-label="Open Rank tracking"
            title="Open Rank tracking"
          >
            <ArrowUpRight />
          </Link>
        ) : (
          <Link
            to="/p/$projectId/rank-tracking"
            params={{ projectId }}
            className={openToolClass}
            aria-label="Open Rank tracking"
            title="Open Rank tracking"
          >
            <ArrowUpRight />
          </Link>
        )
      }
    >
      <QueryState
        query={configsQuery}
        errorFallback="Could not load rank tracking"
      >
        {() =>
          !config ? (
            <ToolNotRun
              icon={TrendingUp}
              tool="Rank tracking"
              description="Track your keywords to see where your website ranks on Google here."
              link={
                <Link to="/p/$projectId/rank-tracking" params={{ projectId }} />
              }
            />
          ) : (
            <QueryState
              query={resultsQuery}
              errorFallback="Could not load rank tracking"
            >
              {(results) => {
                const device =
                  config.devices === "mobile" ? "mobile" : "desktop";
                const ranked = results.rows.map((row) => {
                  const result = row[device];
                  return {
                    keyword: row.keyword,
                    searchVolume: row.searchVolume,
                    position: result.position,
                    change:
                      result.position != null && result.previousPosition != null
                        ? result.previousPosition - result.position
                        : null,
                  };
                });
                const counts = RANK_BUCKETS.map(
                  (bucket) =>
                    ranked.filter((row) => bucketOf(row.position) === bucket)
                      .length,
                );
                const top = sortBy(
                  ranked,
                  [(row) => Math.abs(row.change ?? 0), "desc"],
                  [(row) => row.position ?? Number.MAX_SAFE_INTEGER, "asc"],
                ).slice(0, 5);
                const checkedAt = config.lastCheckedAt!;
                return (
                  <>
                    <LastRunLine
                      parts={[
                        `Last check ${formatRunDay(checkedAt)}`,
                        config.domain,
                        config.locationName
                          ? areaLabel(config.locationName)
                          : LOCATIONS[config.locationCode],
                        DEVICE_LABELS[config.devices],
                        `${formatNumber(ranked.length)} keywords`,
                      ]}
                    />
                    <div className="flex flex-col gap-4">
                      {ranked.length ? (
                        <div>
                          <div
                            className="flex h-2 overflow-hidden rounded-full bg-muted"
                            role="img"
                            aria-label={`Keywords by position on ${formatRunDay(checkedAt)}`}
                          >
                            {RANK_BUCKETS.map((bucket, index) =>
                              counts[index] ? (
                                <span
                                  key={bucket.label}
                                  className={bucket.className}
                                  style={{
                                    width: `${(counts[index] / ranked.length) * 100}%`,
                                  }}
                                />
                              ) : null,
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            {RANK_BUCKETS.map((bucket, index) => (
                              <span key={bucket.label}>
                                <span
                                  className={cn(
                                    "mr-1 inline-block size-2 rounded-full",
                                    bucket.className,
                                  )}
                                />
                                {bucket.label}{" "}
                                <span className="font-medium text-foreground tabular-nums">
                                  {counts[index]}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {top.length ? (
                        <Table className={cardTableClass}>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Keyword</TableHead>
                              <TableHead className="text-right">
                                Position
                              </TableHead>
                              <TableHead className="text-right">
                                Volume
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {top.map((row) => (
                              <TableRow key={row.keyword}>
                                <TableCell className="font-medium">
                                  {row.keyword}
                                </TableCell>
                                <TableCell className={numberCell}>
                                  {row.position ?? "-"}
                                  {row.change ? (
                                    <span
                                      className={cn(
                                        "ml-1.5 text-xs",
                                        row.change > 0
                                          ? "text-green-700 dark:text-success"
                                          : "text-red-700 dark:text-destructive",
                                      )}
                                    >
                                      {row.change > 0 ? "↑" : "↓"}
                                      {Math.abs(row.change)}
                                    </span>
                                  ) : null}
                                </TableCell>
                                <TableCell className={numberCell}>
                                  {formatCompactNumber(row.searchVolume)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      ) : null}
                    </div>
                  </>
                );
              }}
            </QueryState>
          )
        }
      </QueryState>
    </CardShell>
  );
}

export function LocalSeoCard({ projectId }: { projectId: string }) {
  const query = useQuery({
    queryKey: ["dashboardLocalSeo", projectId],
    queryFn: () => getDashboardLocalSeo({ data: { projectId } }),
  });
  const unitQuery = useQuery(distanceUnitQueryOptions());
  const latest = query.data;
  return (
    <CardShell
      title="Local SEO"
      sam="Local SEO"
      icon={<MapPin className="size-5" />}
      action={
        latest ? (
          <Link
            to="/p/$projectId/local-seo/$trackerId"
            params={{ projectId, trackerId: latest.trackerId }}
            className={openToolClass}
            aria-label="Open Local SEO"
            title="Open Local SEO"
          >
            <ArrowUpRight />
          </Link>
        ) : (
          <Link
            to="/p/$projectId/local-seo"
            params={{ projectId }}
            className={openToolClass}
            aria-label="Open Local SEO"
            title="Open Local SEO"
          >
            <ArrowUpRight />
          </Link>
        )
      }
    >
      <QueryState query={query} errorFallback="Could not load Local SEO">
        {(data) =>
          !data ? (
            <ToolNotRun
              icon={MapPin}
              tool="Local SEO"
              description="Check a business on Google Maps to see how it ranks around its area here."
              link={
                <Link to="/p/$projectId/local-seo" params={{ projectId }} />
              }
            />
          ) : (
            <>
              <LastRunLine
                parts={[
                  `Last check ${formatRunTime(data.completedAt)}`,
                  data.title,
                  `${data.gridSize * data.gridSize} points across ${
                    unitQuery.data
                      ? formatDistance(
                          (data.gridSize - 1) * data.spacingKm,
                          unitQuery.data,
                        )
                      : "…"
                  }`,
                ]}
              />
              <div className="flex flex-wrap items-start gap-5">
                {data.grid.length ? (
                  <div
                    role="group"
                    aria-label={`Local search ranking grid for ${data.gridKeyword ?? "the first keyword"}`}
                    className="grid shrink-0 gap-1"
                    style={{
                      // The check's own points: the tracker's area may have changed since.
                      gridTemplateColumns: `repeat(${Math.max(...data.grid.map((point) => point.col)) + 1}, 2rem)`,
                    }}
                  >
                    {data.grid.map((point) => {
                      const done = point.status === LocalPointStatus.Completed;
                      return (
                        <span
                          key={point.id}
                          aria-label={
                            !done
                              ? "Not checked"
                              : point.rank == null
                                ? "Not found"
                                : `Rank ${point.rank}`
                          }
                          className={cn(
                            "grid size-8 place-items-center rounded-full text-xs font-semibold tabular-nums",
                            done && point.rank != null && point.rank <= 20
                              ? cn(bucketOf(point.rank).className, "text-white")
                              : "bg-muted text-muted-foreground",
                          )}
                          style={{
                            gridRow: point.row + 1,
                            gridColumn: point.col + 1,
                          }}
                        >
                          {!done ? "!" : (point.rank ?? "–")}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
                <Table className={cn(cardTableClass, "min-w-0 flex-1")}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Keyword</TableHead>
                      <TableHead className="text-right">Avg rank</TableHead>
                      <TableHead className="text-right">Top 3</TableHead>
                      <TableHead className="text-right">Found</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.keywords.slice(0, 5).map((row) => (
                      <TableRow key={row.scanId}>
                        <TableCell className="font-medium">
                          {row.keyword}
                        </TableCell>
                        <TableCell className={numberCell}>
                          {row.averageRank ?? "-"}
                        </TableCell>
                        <TableCell className={numberCell}>
                          {row.top3Percent == null
                            ? "-"
                            : `${row.top3Percent}%`}
                        </TableCell>
                        <TableCell className={numberCell}>
                          {row.found}/{row.completed}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )
        }
      </QueryState>
    </CardShell>
  );
}

const formatShortDate = (timestamp: string | null) =>
  timestamp ? parseDbTimestamp(timestamp).toLocaleDateString() : "-";

export function SavedKeywordsCard({ projectId }: { projectId: string }) {
  const query = useQuery({
    queryKey: ["savedKeywords", projectId, "dashboard"],
    queryFn: () =>
      getSavedKeywords({
        data: { projectId, pageSize: 50, sort: "fetchedAt", order: "desc" },
      }),
  });
  return (
    <CardShell
      title="Saved keywords"
      sam="Saved keywords"
      icon={<Bookmark className="size-5" />}
      action={
        <Link
          to="/p/$projectId/saved"
          params={{ projectId }}
          className={openToolClass}
          aria-label="Open Saved keywords"
          title="Open Saved keywords"
        >
          <ArrowUpRight />
        </Link>
      }
    >
      <QueryState query={query} errorFallback="Could not load saved keywords">
        {(data) =>
          data.rows.length === 0 ? (
            <EmptyState
              variant="plain"
              icon={Bookmark}
              title="No saved keywords yet"
              description="Save keywords from Keyword research to keep their volume and tags here."
              action={
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={
                    <Link to="/p/$projectId/keywords" params={{ projectId }} />
                  }
                >
                  Open Keyword research
                </Button>
              }
            />
          ) : (
            <>
              <LastRunLine
                parts={[
                  `${formatNumber(data.totalCount)} saved`,
                  data.rows[0].fetchedAt
                    ? `last fetched ${formatRunDay(data.rows[0].fetchedAt)}`
                    : null,
                ]}
              />
              <Table className={cardTableClass}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Keyword</TableHead>
                    <TableHead className="text-right">Volume</TableHead>
                    <TableHead>Tags</TableHead>
                    <TableHead className="text-right">Last fetched</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.slice(0, 5).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.keyword}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatNumber(row.searchVolume)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {row.tags.map((tag) => tag.name).join(", ")}
                      </TableCell>
                      <TableCell className={numberCell}>
                        {formatShortDate(row.fetchedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )
        }
      </QueryState>
    </CardShell>
  );
}
