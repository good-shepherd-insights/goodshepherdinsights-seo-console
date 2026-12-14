/* eslint-disable max-lines, max-lines-per-function -- page-only orchestration stays colocated, as in DomainOverviewPage */
import { useState } from "react";
import { sort, sortBy } from "remeda";
import { areaLabel } from "@/client/features/keywords/page/KeywordAreaField";
import { PageHeader } from "@/client/components/PageHeader";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Play, X } from "lucide-react";
import { Line, LineChart } from "recharts";
import { cn } from "cn";
import { CardShell } from "@/client/components/CardShell";
import {
  ChartGrid,
  ChartXAxis,
  ChartYAxis,
} from "@/client/components/ChartAxes";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/client/components/ui/chart";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import { Skeleton } from "@/client/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import {
  cardTableClass,
  formatRunDay,
  openToolClass,
} from "@/client/features/dashboard/cardParts";
import { formatNumber } from "@/client/features/keywords/utils";
import { useContextUpdate } from "@/client/features/projects/project-context/shared";
import type { CompetitorComparison } from "@/server/features/competitors/CompetitorsService";
import { getCompetitorComparison } from "@/serverFunctions/competitors";
import { parseResearchTarget } from "@/shared/researchScope";

type Site = CompetitorComparison["sites"][number];
type Metric =
  | "organicTraffic"
  | "organicKeywords"
  | "backlinks"
  | "referringDomains";

const METRICS: { key: Metric; title: string }[] = [
  { key: "organicTraffic", title: "Visits from Google a month" },
  { key: "organicKeywords", title: "Keywords" },
  { key: "backlinks", title: "Backlinks" },
  { key: "referringDomains", title: "Referring sites" },
];
const CHART_METRICS: Metric[] = [
  "referringDomains",
  "backlinks",
  "organicTraffic",
];

// The project's site takes the brand color; competitors get these in order.
const COLORS = [
  "#4f7fe0",
  "#16a394",
  "#c2577a",
  "#8a6fd1",
  "#d0812e",
  "#6b7280",
];

const numberCell = "text-right tabular-nums";

/** A site's latest saved numbers, and when each was checked. */
function latest(site: Site) {
  const overview = site.overviews.at(-1);
  const backlinks = site.backlinks.at(-1);
  return {
    organicTraffic: overview?.organicTraffic ?? null,
    organicKeywords: overview?.organicKeywords ?? null,
    backlinks: backlinks?.backlinks ?? null,
    referringDomains: backlinks?.referringDomains ?? null,
    overviewAt: overview?.fetchedAt ?? null,
    backlinksAt: backlinks?.capturedAt ?? null,
  };
}

const checkedAt = (site: Site, metric: Metric) => {
  const values = latest(site);
  return metric === "organicTraffic" || metric === "organicKeywords"
    ? values.overviewAt
    : values.backlinksAt;
};

const hasData = (site: Site) =>
  site.overviews.length > 0 || site.backlinks.length > 0;

/** "7.8× your site", "120 fewer than your site". */
function versusYou(value: number, base: number) {
  if (value === base) return "Same as your site";
  if (base > 0 && value / base >= 1.5)
    return `${(value / base).toFixed(1)}× your site`;
  return value > base
    ? `${formatNumber(value - base)} more than your site`
    : `${formatNumber(base - value)} fewer than your site`;
}

export function CompetitorsPage({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["competitorComparison", projectId];
  const comparison = useQuery({
    queryKey,
    queryFn: () => getCompetitorComparison({ data: { projectId } }),
  });
  // Sites taken out of the comparison; every checked competitor is in by default.
  const [left, setLeft] = useState<string[]>([]);
  const [chartMetric, setChartMetric] = useState<Metric>("referringDomains");
  const [adding, setAdding] = useState("");
  const [problem, setProblem] = useState<string>();
  const contextUpdate = useContextUpdate(projectId, { quiet: true });
  const changeList = (
    update:
      | { addCompetitors: { domain: string }[] }
      | { removeCompetitors: string[] },
    onSuccess?: () => void,
  ) =>
    contextUpdate.mutate([update], {
      onSuccess: () => {
        onSuccess?.();
        void queryClient.invalidateQueries({ queryKey });
        void queryClient.invalidateQueries({
          queryKey: ["dashboardToolRuns", projectId],
        });
      },
    });

  if (comparison.isError && !comparison.data)
    return (
      <main className="mx-auto max-w-[1200px] px-5 pt-8">
        <QueryError
          error={comparison.error}
          fallback="Failed to load your competitors"
          onRetry={() => void comparison.refetch()}
          isRetrying={comparison.isFetching}
        />
      </main>
    );
  if (!comparison.data)
    return (
      <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8">
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </main>
    );

  const { sites, rankings, market } = comparison.data;
  const you = sites.find((site) => site.isProject) ?? null;
  const rivals = sites.filter((site) => !site.isProject);
  const color = (site: Site) =>
    site.isProject
      ? "var(--primary)"
      : COLORS[rivals.indexOf(site) % COLORS.length];
  const picked = rivals.filter(
    (site) => hasData(site) && !left.includes(site.domain),
  );
  const compared = [...(you ? [you] : []), ...picked];
  const toggle = (domain: string) =>
    setLeft((current) =>
      current.includes(domain)
        ? current.filter((entry) => entry !== domain)
        : [...current, domain],
    );
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pt-8 pb-18 text-[15px]">
      <PageHeader
        title="Competitors"
        sam="Competitors page"
        description={
          <>
            {you ? `${you.domain} next to the sites` : "The sites"} you compete
            with{market.name ? ` in ${market.name}` : ""}. Every number is the
            latest one saved; nothing runs on its own.
          </>
        }
      />

      <CardShell title="Your competitors" sam="Competitors">
        <div className="flex flex-col gap-5">
          <p className="text-sm text-muted-foreground">
            Visits and keywords from each site’s last Domain overview
            {market.name ? ` in ${market.name}` : ""}. Backlinks from its last
            Backlinks check. Your own site is the baseline in the comparisons
            below.
          </p>

          {rivals.length ? (
            <Table className={cardTableClass}>
              <TableHeader>
                <TableRow>
                  <TableHead>Site</TableHead>
                  {METRICS.map((metric) => (
                    <TableHead key={metric.key} className="text-right">
                      {metric.title}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Last checked</TableHead>
                  <TableHead className="w-24">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rivals.map((site) => {
                  const values = latest(site);
                  const openLabel = values.overviewAt
                    ? `Open ${site.domain} in Domain overview`
                    : `Run Domain overview for ${site.domain}`;
                  const last = sortBy(
                    [values.overviewAt, values.backlinksAt].filter(
                      (at): at is string => at !== null,
                    ),
                    (at) => at,
                  ).at(-1);
                  return (
                    <TableRow key={site.domain}>
                      <TableCell className="font-medium">
                        {site.domain}
                      </TableCell>
                      {last ? (
                        <>
                          {METRICS.map((metric) => (
                            <TableCell key={metric.key} className={numberCell}>
                              {values[metric.key] === null ? (
                                <span className="text-muted-foreground">
                                  Not checked
                                </span>
                              ) : (
                                formatNumber(values[metric.key])
                              )}
                            </TableCell>
                          ))}
                          <TableCell className={numberCell}>
                            {formatRunDay(last)}
                          </TableCell>
                        </>
                      ) : (
                        <TableCell
                          colSpan={METRICS.length + 1}
                          className="text-right text-muted-foreground"
                        >
                          Not checked yet
                        </TableCell>
                      )}
                      <TableCell>
                        <span className="flex justify-end">
                          <Link
                            to="/p/$projectId/domain"
                            params={{ projectId }}
                            search={{
                              domain: site.domain,
                              loc: market.locationCode,
                            }}
                            className={openToolClass}
                            aria-label={openLabel}
                            title={openLabel}
                          >
                            {values.overviewAt ? <ArrowUpRight /> : <Play />}
                          </Link>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className={openToolClass}
                            aria-label={`Remove ${site.domain}`}
                            title={`Remove ${site.domain}`}
                            disabled={contextUpdate.isPending}
                            onClick={() =>
                              changeList({ removeCompetitors: [site.domain] })
                            }
                          >
                            <X />
                          </Button>
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground">
              No competitors yet. Add the sites you compete with below.
            </p>
          )}

          {rivals.length ? (
            <div className="flex flex-col gap-4 border-t pt-4">
              <div
                role="group"
                aria-label="Sites to compare"
                className="flex flex-wrap items-center gap-2.5"
              >
                <span className="text-sm text-muted-foreground">Compare</span>
                {you ? (
                  <span className="inline-flex min-h-10 items-center gap-2 rounded-full border border-primary bg-muted px-3.5 text-sm">
                    <Dot color={color(you)} />
                    {you.domain} · your site
                  </span>
                ) : null}
                <span
                  aria-hidden="true"
                  className="text-sm text-muted-foreground"
                >
                  with
                </span>
                {rivals.map((site) => {
                  const checked = hasData(site);
                  const on = checked && !left.includes(site.domain);
                  return (
                    <button
                      key={site.domain}
                      type="button"
                      aria-pressed={on}
                      disabled={!checked}
                      title={
                        checked
                          ? on
                            ? "Remove from the comparison"
                            : "Add to the comparison"
                          : "Run a Domain overview for this site first"
                      }
                      onClick={() => toggle(site.domain)}
                      style={on ? { borderColor: color(site) } : undefined}
                      className={cn(
                        "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm disabled:cursor-not-allowed disabled:text-muted-foreground",
                        on && "bg-muted",
                      )}
                    >
                      <Dot color={checked ? color(site) : "var(--border)"} />
                      {checked
                        ? site.domain
                        : `${site.domain} · not checked yet`}
                    </button>
                  );
                })}
              </div>
              <p className="text-sm text-muted-foreground">
                {picked.length
                  ? `Each box ranks ${you ? "your site and " : ""}the ${picked.length === 1 ? "competitor" : `${picked.length} competitors`} you picked, highest first. Bars are to scale within the box.`
                  : "Pick at least one competitor to compare with your site."}
              </p>
              {picked.length ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {METRICS.map((metric) => (
                    <MetricPanel
                      key={metric.key}
                      title={metric.title}
                      metric={metric.key}
                      sites={compared}
                      you={you}
                      color={color}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <form
            className="flex flex-wrap items-end gap-3 border-t pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = parseResearchTarget(adding);
              if (!parsed.ok) return setProblem(parsed.message);
              changeList(
                { addCompetitors: [{ domain: parsed.target.hostname }] },
                () => setAdding(""),
              );
            }}
          >
            <label className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
              <span className="text-sm text-muted-foreground">
                Add a competitor
              </span>
              <Input
                value={adding}
                placeholder="competitor.com"
                aria-describedby="add-competitor-note"
                aria-invalid={problem !== undefined}
                onChange={(event) => {
                  setAdding(event.target.value);
                  setProblem(undefined);
                }}
              />
            </label>
            <Button type="submit" disabled={contextUpdate.isPending}>
              Add
            </Button>
            {problem || contextUpdate.isError ? (
              <p role="alert" className="basis-full text-sm text-destructive">
                {problem ?? "Could not save. Try again."}
              </p>
            ) : null}
            <p
              id="add-competitor-note"
              className="basis-full text-sm text-muted-foreground"
            >
              This list is the one in Context. Adding or removing a site here
              changes it there too.
            </p>
          </form>
        </div>
      </CardShell>

      <CardShell title="Over time" sam="Competitors over time">
        <OverTime
          sites={compared}
          rivalsWithoutChecks={rivals.filter((site) => !hasData(site))}
          metric={chartMetric}
          onMetric={setChartMetric}
          color={color}
        />
      </CardShell>

      <CardShell
        title="Keyword gaps"
        sam="Keyword gaps"
        meta={market.name ? `Searches in ${market.name}` : undefined}
      >
        {you && rivals.length ? (
          <KeywordGaps
            projectId={projectId}
            you={you}
            rivals={rivals}
            locationCode={market.locationCode}
          />
        ) : (
          <p className="text-muted-foreground">
            Add a competitor above to see the searches it shows up for and you
            don’t.
          </p>
        )}
      </CardShell>

      <CardShell
        title="Rankings on your tracked keywords"
        sam="Rankings on your tracked keywords"
        action={
          <Link
            to="/p/$projectId/rank-tracking"
            params={{ projectId }}
            className={openToolClass}
            aria-label="Open Rank tracking"
            title="Open Rank tracking"
          >
            <ArrowUpRight />
          </Link>
        }
      >
        {rankings && you ? (
          <Rankings rankings={rankings} sites={compared} />
        ) : (
          <p className="text-muted-foreground">
            Track your site’s keywords in Rank tracking to compare positions
            here. A competitor shows once you track its site with the same
            keywords.
          </p>
        )}
      </CardShell>
    </main>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 flex-none rounded-full"
      style={{ background: color }}
    />
  );
}

function MetricPanel({
  title,
  metric,
  sites,
  you,
  color,
}: {
  title: string;
  metric: Metric;
  sites: Site[];
  you: Site | null;
  color: (site: Site) => string;
}) {
  const valued = sort(
    sites
      .map((site) => ({ site, value: latest(site)[metric] }))
      .filter(
        (entry): entry is { site: Site; value: number } => entry.value !== null,
      ),
    (a, b) => b.value - a.value,
  );
  const missing = sites.filter((site) => latest(site)[metric] === null);
  const max = Math.max(1, ...valued.map((entry) => entry.value));
  const base = you ? latest(you)[metric] : null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <h3 className="font-medium">{title}</h3>
      {valued.map(({ site, value }, index) => {
        const at = checkedAt(site, metric);
        const rank =
          index === 0 ? "Highest" : `#${index + 1} of ${valued.length}`;
        const versus =
          !site.isProject && base !== null ? versusYou(value, base) : null;
        return (
          <div key={site.domain} className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-sm">
              <Dot color={color(site)} />
              <span className="min-w-0 flex-auto truncate">
                {site.domain}
                {site.isProject ? " (your site)" : ""}
              </span>
              <span className="tabular-nums">{formatNumber(value)}</span>
            </div>
            <div aria-hidden="true" className="h-2 rounded-full bg-muted">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(2, Math.round((value / max) * 100))}%`,
                  background: color(site),
                }}
              />
            </div>
            <div className="text-[13px] text-muted-foreground">
              {[rank, versus, at ? `checked ${formatRunDay(at)}` : null]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        );
      })}
      {missing.map((site) => (
        <div
          key={site.domain}
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Dot color={color(site)} />
          <span className="min-w-0 flex-auto truncate">
            {site.domain}
            {site.isProject ? " (your site)" : ""}
          </span>
          <span>Not checked yet</span>
        </div>
      ))}
    </div>
  );
}

const day = (timestamp: string) => timestamp.slice(0, 10);
// Noon UTC keeps a day on the same date in every time zone.
const dayLabel = (at: string) => formatRunDay(`${at}T12:00:00Z`);

function OverTime({
  sites,
  rivalsWithoutChecks,
  metric,
  onMetric,
  color,
}: {
  sites: Site[];
  rivalsWithoutChecks: Site[];
  metric: Metric;
  onMetric: (metric: Metric) => void;
  color: (site: Site) => string;
}) {
  // One row per day any site was checked; a site's line joins its own checks.
  const points = sites.flatMap((site) =>
    metric === "organicTraffic"
      ? site.overviews.map((entry) => ({
          site,
          at: day(entry.fetchedAt),
          value: entry.organicTraffic,
        }))
      : site.backlinks.map((entry) => ({
          site,
          at: day(entry.capturedAt),
          value:
            entry[metric === "backlinks" ? "backlinks" : "referringDomains"],
        })),
  );
  const days = sortBy(
    [...new Set(points.map((point) => point.at))],
    (at) => at,
  );
  const data = days.map((at) => ({
    at,
    ...Object.fromEntries(
      points
        .filter((point) => point.at === at && point.value !== null)
        .map((point) => [point.site.domain, point.value]),
    ),
  }));
  const config = Object.fromEntries(
    sites.map((site) => [
      site.domain,
      { label: site.domain, color: color(site) },
    ]),
  ) satisfies ChartConfig;
  const withChecks = sites.filter((site) =>
    points.some((point) => point.site === site && point.value !== null),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Compare by"
          className="flex flex-wrap gap-2"
        >
          {CHART_METRICS.map((key) => (
            <Button
              key={key}
              type="button"
              variant={key === metric ? "secondary" : "ghost"}
              aria-pressed={key === metric}
              onClick={() => onMetric(key)}
            >
              {METRICS.find((entry) => entry.key === key)!.title.replace(
                " a month",
                "",
              )}
            </Button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground">
          Each point is a day you checked that site
        </span>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {sites.map((site) => (
          <li key={site.domain} className="flex items-center gap-2">
            <Dot color={color(site)} />
            {site.domain}
            {withChecks.includes(site) ? "" : ": no checks yet"}
          </li>
        ))}
        {rivalsWithoutChecks.map((site) => (
          <li key={site.domain} className="text-muted-foreground">
            {site.domain}: no checks yet
          </li>
        ))}
      </ul>
      {withChecks.length ? (
        <ChartContainer
          config={config}
          className="h-64"
          aria-label="Competitors over time"
        >
          <LineChart
            data={data}
            margin={{ left: 8, right: 8, top: 8, bottom: 0 }}
          >
            <ChartGrid />
            <ChartXAxis
              dataKey="at"
              tickFormatter={(at: string) => dayLabel(at)}
            />
            <ChartYAxis
              width={60}
              tickFormatter={(value: number) => formatNumber(value)}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(at) => dayLabel(String(at))}
                />
              }
            />
            {withChecks.map((site) => (
              <Line
                key={site.domain}
                type="monotone"
                dataKey={site.domain}
                stroke={color(site)}
                strokeWidth={2}
                dot
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ChartContainer>
      ) : (
        <p className="text-muted-foreground">
          Nothing checked yet. Run a Domain overview or a Backlinks check for
          these sites and each check shows here.
        </p>
      )}
    </div>
  );
}

function Rankings({
  rankings,
  sites,
}: {
  rankings: NonNullable<CompetitorComparison["rankings"]>;
  sites: Site[];
}) {
  const cell = (site: Site, row: (typeof rankings.rows)[number]) => {
    if (!(site.domain in row.positions)) return "–";
    const position = row.positions[site.domain];
    return position === null
      ? `Not in top ${rankings.depth[site.domain] ?? 100}`
      : String(position);
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Google position on {rankings.device}
        {rankings.location ? `, ${areaLabel(rankings.location)}` : ""}
        {rankings.checkedAt
          ? `, checked ${formatRunDay(rankings.checkedAt)}`
          : ""}
        . Shows your site and the competitors picked above. A competitor shows
        here once you track its site with the same keywords. A dash means that
        site doesn’t track the keyword.
        {rankings.trackedCount > rankings.rows.length
          ? ` Your best ${rankings.rows.length} of ${rankings.trackedCount} keywords.`
          : ""}
      </p>
      <Table className={cardTableClass}>
        <TableHeader>
          <TableRow>
            <TableHead>Keyword</TableHead>
            {sites.map((site) => (
              <TableHead key={site.domain} className="text-right">
                {site.domain}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rankings.rows.map((row) => (
            <TableRow key={row.keyword}>
              <TableCell>{row.keyword}</TableCell>
              {sites.map((site) => (
                <TableCell key={site.domain} className={numberCell}>
                  {cell(site, row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Searches a competitor ranks for where you rank lower or not at all, and the
 * ones you share, from each site's newest stored keyword list. Nothing is bought.
 */
function KeywordGaps({
  projectId,
  you,
  rivals,
  locationCode,
}: {
  projectId: string;
  you: Site;
  rivals: Site[];
  locationCode: number;
}) {
  const [picked, setPicked] = useState(
    () => (rivals.find((site) => site.keywords) ?? rivals[0]).domain,
  );
  const [show, setShow] = useState<"gaps" | "shared">("gaps");
  const rival = rivals.find((site) => site.domain === picked) ?? rivals[0];
  const missing = [you, rival].filter((site) => !site.keywords);

  const yours = new Map(
    (you.keywords?.rows ?? []).map((row) => [
      row.keyword.toLowerCase(),
      row.position,
    ]),
  );
  const rows = sort(
    (rival.keywords?.rows ?? []).map((row) => ({
      ...row,
      yours: yours.get(row.keyword.toLowerCase()),
    })),
    (a, b) => (b.searchVolume ?? 0) - (a.searchVolume ?? 0),
  );
  const shared = rows.filter((row) => row.yours != null);
  const gaps = rows.filter(
    (row) =>
      row.yours == null || (row.position != null && row.yours > row.position),
  );
  const shown = show === "gaps" ? gaps : shared;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        Searches a competitor shows up for where you rank lower or not at all,
        from each site’s last saved keyword list (its top keywords by visits). A
        dash means the keyword isn’t in your list.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          Compare with
          <Select
            items={rivals.map((site) => ({
              value: site.domain,
              label: site.domain,
            }))}
            value={rival.domain}
            onValueChange={(domain) => {
              if (domain != null) setPicked(domain);
            }}
          >
            <SelectTrigger aria-label="Compare with">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rivals.map((site) => (
                <SelectItem key={site.domain} value={site.domain}>
                  {site.domain}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {[rival, you].map((site) =>
          site.keywords ? (
            <span key={site.domain} className="text-sm text-muted-foreground">
              {site.domain}: keywords from{" "}
              {formatRunDay(site.keywords.fetchedAt)}
            </span>
          ) : null,
        )}
      </div>
      {missing.length ? (
        <ul className="flex flex-col gap-2">
          {missing.map((site) => (
            <li key={site.domain} className="flex items-center gap-2">
              <span>{site.domain}: Not checked yet</span>
              <Link
                to="/p/$projectId/domain"
                params={{ projectId }}
                search={{
                  domain: site.domain,
                  loc: locationCode,
                  tab: "keywords",
                }}
                className={openToolClass}
                aria-label={`Check ${site.domain}’s keywords`}
                title={`Check ${site.domain}’s keywords`}
              >
                <Play />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {(
              [
                ["gaps", `Gaps (${gaps.length})`],
                ["shared", `Shared (${shared.length})`],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                variant={key === show ? "secondary" : "ghost"}
                aria-pressed={key === show}
                onClick={() => setShow(key)}
              >
                {label}
              </Button>
            ))}
          </div>
          {shown.length ? (
            <Table className={cardTableClass}>
              <TableHeader>
                <TableRow>
                  <TableHead>Keyword</TableHead>
                  <TableHead className="text-right">Searches a month</TableHead>
                  <TableHead className="text-right">{rival.domain}</TableHead>
                  <TableHead className="text-right">{you.domain}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((row) => (
                  <TableRow key={row.keyword}>
                    <TableCell>{row.keyword}</TableCell>
                    <TableCell className={numberCell}>
                      {row.searchVolume == null
                        ? "–"
                        : formatNumber(row.searchVolume)}
                    </TableCell>
                    <TableCell className={numberCell}>
                      {row.position ?? "–"}
                    </TableCell>
                    <TableCell className={numberCell}>
                      {row.yours ?? "–"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-muted-foreground">
              {show === "gaps"
                ? `You rank at or above ${rival.domain} on every keyword in its list.`
                : `None of ${rival.domain}’s keywords are in your list.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
