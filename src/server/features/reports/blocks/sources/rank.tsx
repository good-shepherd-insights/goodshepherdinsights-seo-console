/* eslint-disable max-lines -- the rank source keeps its reader and block bodies together */
import { reverse, sortBy } from "remeda";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import { getLatestResults } from "@/server/features/rank-tracking/services/rankTrackingResults";
import type { ChartResult } from "@/server/features/reports/blocks/chartData";
import { RankTrackingService } from "@/server/features/rank-tracking/services/RankTrackingService";
import {
  average,
  day,
  daysBetween,
  fullDay,
  num,
  pathOf,
} from "@/server/features/reports/blocks/format";
import {
  BAND_COLORS,
  Bars,
  LineChart,
  PositionChange,
  SERIES_COLORS,
  STATUS_COLORS,
  Stacked,
  Table,
  Tiles,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Rank tracking blocks: rank_tracking_configs, rank_tracking_keywords,
 * rank_check_runs and rank_snapshots, read through the tracker's position
 * matrix (completed full runs only). Nothing here calls Google or bills.
 */

const RUN_LIMIT = 60;
const STALE_DAYS = 35;
const DEVICE_WORD = { mobile: "mobile", desktop: "computer" } as const;

type Device = "mobile" | "desktop";
type Run = { id: string; at: string };
type Keyword = {
  id: string;
  keyword: string;
  volume: number | null;
  url: string | null;
};

type RankData = {
  domain: string;
  device: Device;
  depth: number;
  area: string | null;
  keywords: Keyword[];
  /** Completed full runs, newest first. */
  runs: Run[];
  current: Run;
  previous: Run | null;
  /** Position in a run: a number, null = not in the top `depth`, undefined = not checked. */
  pos: (run: Run, keywordId: string) => number | null | undefined;
  failedNote: string | null;
};

const bareDomain = (value: string | null) =>
  (value ?? "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/^www\./, "");

function pickCompare(
  runs: Run[],
  current: Run,
  compare: NonNullable<ReportBlock["options"]>["compare"],
): Run | null {
  const older = runs.filter((run) => run.at < current.at);
  if (compare === "none") return null;
  if (compare === "month_start") {
    const month = current.at.slice(0, 7);
    const first = older.filter((run) => run.at.startsWith(month)).at(-1);
    return first ?? null;
  }
  if (compare === "year_ago") {
    const target = Date.parse(current.at) - 365 * 86_400_000;
    const near = sortBy(older, (run) =>
      Math.abs(Date.parse(run.at) - target),
    )[0];
    return near && Math.abs(Date.parse(near.at) - target) <= 20 * 86_400_000
      ? near
      : null;
  }
  return older[0] ?? null;
}

async function readRank(
  ctx: ReportContext,
  block: ReportBlock,
  deviceOverride?: Device,
): Promise<RankData | null> {
  const options = block.options ?? {};
  const configs = await ctx.once("rank:configs", () =>
    RankTrackingService.getConfigs(ctx.project.id, ctx.project.domain),
  );
  const own = bareDomain(ctx.project.domain);
  const config =
    configs.find((candidate) => candidate.domain === own) ?? configs[0];
  if (!config) return null;
  const device: Device =
    deviceOverride ??
    (options.device === "desktop" || options.device === "mobile"
      ? options.device
      : config.devices === "desktop"
        ? "desktop"
        : "mobile");
  if (config.devices !== "both" && config.devices !== device) return null;

  const history = await ctx.once(`rank:history:${config.id}:${device}`, () =>
    RankTrackingService.getPositionHistory({
      configId: config.id,
      projectId: ctx.project.id,
      device,
      runLimit: RUN_LIMIT,
    }),
  );
  const [latest, results] = await Promise.all([
    ctx.once(`rank:latest:${config.id}`, () =>
      RankTrackingRepository.getLatestRunForConfig(config.id),
    ),
    ctx.once(`rank:results:${config.id}`, () =>
      getLatestResults(config.id, ctx.project.id),
    ),
  ]);

  const runMap = new Map<string, Run>();
  const cells = new Map<string, number | null>();
  for (const cell of history.cells) {
    runMap.set(cell.runId, { id: cell.runId, at: cell.checkedAt });
    if (cell.checked)
      cells.set(`${cell.runId}:${cell.trackingKeywordId}`, cell.position);
  }
  const runs = sortBy([...runMap.values()], [(run) => run.at, "desc"]);
  const thisMonth = ctx.now.slice(0, 7);
  const current =
    options.run === "this_month"
      ? runs.find((run) => run.at.startsWith(thisMonth))
      : runs[0];
  if (!current) return null;

  const urls = new Map(
    results.rows.map((row) => [row.trackingKeywordId, row[device].rankingUrl]),
  );
  const failedNote =
    latest?.status === "failed" &&
    latest.startedAt > current.at &&
    options.run !== "this_month"
      ? `The ${day(latest.startedAt)} run failed. Showing ${day(current.at)}.`
      : null;

  return {
    domain: config.domain,
    device,
    depth: config.serpDepth,
    area: config.locationName ?? null,
    keywords: history.keywords.map((keyword) => ({
      id: keyword.id,
      keyword: keyword.keyword,
      volume: keyword.searchVolume,
      url: urls.get(keyword.id) ?? null,
    })),
    runs,
    current,
    previous: pickCompare(runs, current, options.compare),
    pos: (run, keywordId) => {
      const key = `${run.id}:${keywordId}`;
      return cells.has(key) ? (cells.get(key) ?? null) : undefined;
    },
    failedNote,
  };
}

type Stats = {
  checked: number;
  page1: number;
  top3: number;
  average: number | null;
  missing: number;
  bands: number[];
};

function stats(data: RankData, run: Run): Stats {
  const positions = data.keywords.flatMap((keyword) => {
    const position = data.pos(run, keyword.id);
    return position === undefined ? [] : [position];
  });
  const found = positions.filter((p): p is number => p !== null);
  return {
    checked: positions.length,
    page1: found.filter((p) => p <= 10).length,
    top3: found.filter((p) => p <= 3).length,
    average: average(found),
    missing: positions.length - found.length,
    bands: [
      found.filter((p) => p <= 3).length,
      found.filter((p) => p >= 4 && p <= 10).length,
      found.filter((p) => p >= 11 && p <= 20).length,
      positions.length - found.filter((p) => p <= 20).length,
    ],
  };
}

function moves(data: RankData) {
  if (!data.previous) return [];
  const previous = data.previous;
  return data.keywords.flatMap((keyword) => {
    const from = data.pos(previous, keyword.id);
    const to = data.pos(data.current, keyword.id);
    if (typeof from !== "number" || typeof to !== "number") return [];
    return [{ keyword: keyword.keyword, from, to, gain: from - to }];
  });
}

function scope(data: RankData) {
  return `Google, ${DEVICE_WORD[data.device]}`;
}

function dates(data: RankData) {
  return data.previous
    ? `checks of ${day(data.previous.at)} and ${fullDay(data.current.at)}`
    : `check of ${fullDay(data.current.at)}`;
}

function base(data: RankData, ctx: ReportContext): Resolved {
  const now = stats(data, data.current);
  const then = data.previous ? stats(data, data.previous) : null;
  const moved = moves(data);
  const up = moved.filter((m) => m.gain > 0).length;
  const down = moved.filter((m) => m.gain < 0).length;
  const facts = [
    `Rank tracking for ${data.domain} (${scope(data)}${data.area ? `, ${data.area}` : ""}), ${dates(data)}: ${now.checked} keywords checked.`,
    `On page 1 of Google: ${now.page1} of ${now.checked}${then ? ` (was ${then.page1})` : ""}. In the top 3: ${now.top3}${then ? ` (was ${then.top3})` : ""}.`,
    now.average !== null
      ? `Average position: ${num(now.average, 1)}${then?.average != null ? ` (was ${num(then.average, 1)})` : ""}.`
      : "No keyword is in the top results yet.",
    then ? `Moved up: ${up}. Moved down: ${down}.` : "",
    `Not in the top ${data.depth}: ${now.missing}.`,
    ...sortBy(data.keywords, [(k) => k.volume ?? 0, "desc"])
      .slice(0, 15)
      .map((keyword) => {
        const to = data.pos(data.current, keyword.id);
        const from = data.previous
          ? data.pos(data.previous, keyword.id)
          : undefined;
        const where = (p: number | null | undefined) =>
          p === undefined
            ? "not checked"
            : p === null
              ? `not in top ${data.depth}`
              : `position ${p}`;
        return `"${keyword.keyword}": ${where(to)}${data.previous ? ` (was ${where(from)})` : ""}${keyword.volume ? `, ${num(keyword.volume)} searches a month` : ""}${keyword.url ? `, page ${pathOf(keyword.url)}` : ""}.`;
      }),
  ].filter(Boolean);
  const stale = daysBetween(data.current.at, ctx.now) > STALE_DAYS;
  return {
    state: data.failedNote ? "failed" : stale ? "stale" : "ready",
    date: data.current.at,
    note: data.failedNote ?? undefined,
    facts,
    headline: [
      ...(then
        ? [{ value: `${up} of ${now.checked}`, label: "keywords moved up" }]
        : []),
      {
        value: num(now.page1),
        label: then
          ? `on page 1, ${now.page1 === then.page1 ? "same as before" : `${now.page1 > then.page1 ? "up" : "down"} from ${then.page1}`}`
          : "on page 1",
      },
      ...(now.average !== null
        ? [
            {
              value: num(now.average, 1),
              label:
                then?.average != null
                  ? `average position, from ${num(then.average, 1)}`
                  : "average position",
            },
          ]
        : []),
    ],
    method: {
      label: "Rankings",
      detail: `Rank tracking · ${scope(data)}${data.area ? ` · ${data.area}` : ""} · ${data.previous ? `checked ${day(data.previous.at)} and ${fullDay(data.current.at)}` : `checked ${fullDay(data.current.at)}`}`,
    },
  };
}

const NO_RANK =
  "No rank tracking yet. Pick keywords to track and Waypoint checks where you show up on Google.";

async function withRank(
  block: ReportBlock,
  ctx: ReportContext,
  draw: (data: RankData, resolved: Resolved) => Resolved,
): Promise<Resolved> {
  const data = await readRank(ctx, block);
  if (!data) return empty(NO_RANK);
  return draw(data, base(data, ctx));
}

export function rankKpis(block: ReportBlock, ctx: ReportContext) {
  return withRank(block, ctx, (data, resolved) => {
    const now = stats(data, data.current);
    const then = data.previous ? stats(data, data.previous) : null;
    const since = data.previous ? `since ${day(data.previous.at)}` : "";
    const moved = moves(data);
    const up = moved.filter((m) => m.gain > 0).length;
    const down = moved.filter((m) => m.gain < 0).length;
    const countTile = (
      label: string,
      value: number,
      before: number | undefined,
    ): Tile => ({
      label,
      value: num(value),
      unit: `of ${now.checked}`,
      change:
        before === undefined
          ? undefined
          : value === before
            ? { rest: `Same as ${day(data.previous?.at)}` }
            : {
                lead: `${value > before ? "+" : "−"}${Math.abs(value - before)}`,
                tone: value > before ? "up" : "down",
                rest: since,
              },
    });
    const all: Record<string, Tile> = {
      page1: countTile("On page 1", now.page1, then?.page1),
      top3: countTile("In the top 3", now.top3, then?.top3),
      average: {
        label: "Average position",
        value: now.average === null ? null : num(now.average, 1),
        missing: `None in the top ${data.depth}`,
        change:
          now.average !== null &&
          then?.average != null &&
          now.average !== then.average
            ? {
                lead: `${num(Math.abs(then.average - now.average), 1)} ${now.average < then.average ? "better" : "worse"}`,
                tone: now.average < then.average ? "up" : "down",
                rest: `than ${num(then.average, 1)}`,
              }
            : then?.average != null
              ? { rest: `Same as ${day(data.previous?.at)}` }
              : undefined,
      },
      up: {
        label: "Moved up",
        value: then ? num(up) : null,
        unit: `of ${now.checked}`,
        missing: "Needs two checks",
        change: { rest: `${num(down)} moved down` },
      },
      down: {
        label: "Moved down",
        value: then ? num(down) : null,
        unit: `of ${now.checked}`,
        missing: "Needs two checks",
        change: { rest: `${num(up)} moved up` },
      },
      missing: {
        label: `Not in top ${data.depth}`,
        value: num(now.missing),
        unit: `of ${now.checked}`,
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["page1", "top3", "average", "up"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return { ...resolved, bare: !block.title, body: <Tiles tiles={tiles} /> };
  });
}

function bandParts(values: number[]) {
  const labels = ["Top 3", "4 to 10", "11 to 20", "Below 20"];
  return values.map((value, i) => ({
    label: labels[i] ?? "",
    value,
    color: BAND_COLORS[i] ?? "#c9ccd2",
  }));
}

function rankBandsBody(data: RankData) {
  const rows = [
    ...(data.previous
      ? [
          {
            label: day(data.previous.at),
            parts: bandParts(stats(data, data.previous).bands),
          },
        ]
      : []),
    {
      label: day(data.current.at),
      parts: bandParts(stats(data, data.current).bands),
    },
  ];
  return <Stacked rows={rows} />;
}

export function rankBands(block: ReportBlock, ctx: ReportContext) {
  return withRank(block, ctx, (data, resolved) => ({
    ...resolved,
    title: "Keywords by position",
    caption: `${stats(data, data.current).checked} keywords · ${scope(data)}`,
    body: rankBandsBody(data),
  }));
}

/**
 * Average position per check, oldest first. With `months`, only the last
 * check of each month in that many months is drawn, labelled by month.
 */
function rankTrendBody(data: RankData, months?: number) {
  const runs = reverse(data.runs);
  let picked: { label: string; run: Run }[];
  if (months) {
    const from = new Date(data.current.at);
    from.setUTCDate(1);
    from.setUTCMonth(from.getUTCMonth() - (months - 1));
    const byMonth = new Map<string, Run>();
    for (const run of runs) {
      if (new Date(run.at) < from) continue;
      byMonth.set(run.at.slice(0, 7), run);
    }
    picked = [...byMonth.values()].map((run) => ({
      label: new Date(run.at).toLocaleDateString("en-US", {
        month: "short",
        timeZone: "UTC",
      }),
      run,
    }));
  } else {
    picked = runs.slice(-12).map((run) => ({ label: day(run.at), run }));
  }
  const points = picked.map(({ label, run }) => ({
    label,
    value: stats(data, run).average,
  }));
  if (points.filter((p) => p.value !== null).length < 2) return null;
  return {
    count: points.length,
    body: (
      <LineChart
        label="Average position over time"
        lowerIsBetter
        series={[{ name: "You", color: SERIES_COLORS[0], points }]}
      />
    ),
  };
}

export function rankTrend(block: ReportBlock, ctx: ReportContext) {
  return withRank(block, ctx, (data, resolved) => {
    const months = block.options?.limit;
    const trend = rankTrendBody(data, months);
    if (!trend)
      return empty(
        months
          ? "The trend needs rank checks in at least two months."
          : "The trend needs at least two rank checks.",
      );
    return {
      ...resolved,
      title: months
        ? `Average position, last ${months} months`
        : "Average position over time",
      caption: months
        ? "Lower is better · monthly checks"
        : `Lower is better · ${scope(data)} · ${trend.count} checks`,
      body: trend.body,
    };
  });
}

export function rankTable(block: ReportBlock, ctx: ReportContext) {
  return withRank(block, ctx, (data, resolved) => {
    const rows = sortBy(data.keywords, [(k) => k.volume ?? -1, "desc"]);
    const showUrl = rows.some((row) => row.url);
    const where = (p: number | null | undefined) =>
      p === undefined ? "–" : p === null ? `Not in top ${data.depth}` : num(p);
    const previous = data.previous;
    const table = (list: typeof rows) => (
      <Table
        rows={list}
        columns={[
          { header: "Keyword", cell: (row) => row.keyword },
          ...(showUrl
            ? [
                {
                  header: "Page",
                  cell: (row: Keyword) => (row.url ? pathOf(row.url) : "–"),
                },
              ]
            : []),
          ...(previous
            ? [
                {
                  header: day(previous.at),
                  right: true,
                  cell: (row: Keyword) => (
                    <span className="mut">
                      {where(data.pos(previous, row.id))}
                    </span>
                  ),
                },
              ]
            : []),
          {
            header: day(data.current.at),
            right: true,
            cell: (row) => <b>{where(data.pos(data.current, row.id))}</b>,
          },
          ...(previous
            ? [
                {
                  header: "Change",
                  right: true,
                  cell: (row: Keyword) => {
                    const from = data.pos(previous, row.id);
                    const to = data.pos(data.current, row.id);
                    return (
                      <PositionChange
                        from={typeof from === "number" ? from : null}
                        to={typeof to === "number" ? to : null}
                      />
                    );
                  },
                },
              ]
            : []),
          {
            header: "Searches/mo",
            right: true,
            cell: (row) => (row.volume === null ? "–" : num(row.volume)),
          },
        ]}
      />
    );
    const limit = block.options?.limit ?? 25;
    const cut = rows.length > limit;
    return {
      ...resolved,
      state: cut && resolved.state === "ready" ? "partial" : resolved.state,
      title: "Keyword table",
      caption: "Most searched first",
      splits: true,
      partial: cut
        ? `Showing ${limit} of ${rows.length}, sorted by searches.`
        : undefined,
      body: table(cut ? rows.slice(0, limit) : rows),
      appendix:
        cut || block.options?.appendix
          ? {
              title: "Every tracked keyword",
              caption: `${rows.length} keywords · Rank tracking · ${fullDay(data.current.at)}`,
              body: table(rows),
            }
          : undefined,
    };
  });
}

export function rankMovers(block: ReportBlock, ctx: ReportContext) {
  return withRank(block, ctx, (data, resolved) => {
    const moved = moves(data).filter((m) => m.gain !== 0);
    if (!data.previous || moved.length === 0)
      return empty("Biggest movers need two rank checks with a change.");
    const limit = block.options?.limit ?? 6;
    const ups = sortBy(
      moved.filter((m) => m.gain > 0),
      [(m) => m.gain, "desc"],
    );
    const downs = sortBy(
      moved.filter((m) => m.gain < 0),
      [(m) => m.gain, "asc"],
    );
    const rows = [
      ...ups.slice(0, Math.ceil(limit / 2)),
      ...downs.slice(0, Math.floor(limit / 2)),
    ];
    return {
      ...resolved,
      title: "Biggest movers",
      caption: `${day(data.previous.at)} to ${day(data.current.at)}`,
      body: (
        <>
          <Bars
            rows={rows.map((row) => ({
              label: row.keyword,
              value: row.gain,
              color: row.gain > 0 ? STATUS_COLORS.good : STATUS_COLORS.fix,
            }))}
            format={(value) => (value > 0 ? `↑${value}` : `↓${-value}`)}
          />
          <p className="cap">Places gained in green, places lost in red.</p>
        </>
      ),
    };
  });
}

/** Chart kit: average position over time, keywords by band, or movement. */
export async function rankChart(
  block: ReportBlock,
  ctx: ReportContext,
  metric: "position" | "bands" | "movement",
): Promise<ChartResult> {
  const data = await readRank(ctx, block);
  if (!data) return empty(NO_RANK);
  const resolved = base(data, ctx);
  if (metric === "bands") {
    const rows = [
      ...(data.previous
        ? [
            {
              label: day(data.previous.at),
              parts: bandParts(stats(data, data.previous).bands),
            },
          ]
        : []),
      {
        label: day(data.current.at),
        parts: bandParts(stats(data, data.current).bands),
      },
    ];
    return { resolved, data: { shape: "parts", rows } };
  }
  if (metric === "movement") {
    if (!data.previous) return empty("Movement needs two rank checks.");
    const moved = moves(data).filter((m) => m.gain !== 0);
    const take = block.options?.limit ?? 5;
    const ups = sortBy(
      moved.filter((m) => m.gain > 0),
      [(m) => m.gain, "desc"],
    );
    const downs = sortBy(
      moved.filter((m) => m.gain < 0),
      [(m) => m.gain, "asc"],
    );
    const rows = [
      ...ups.slice(0, Math.ceil(take * 0.6)),
      ...downs.slice(0, Math.floor(take * 0.4)),
    ];
    if (rows.length === 0)
      return empty("No keyword moved between the two checks.");
    const page1 =
      rows.some((r) => r.from > 10 || r.to > 10) &&
      rows.some((r) => r.from <= 10 || r.to <= 10);
    return {
      resolved,
      data: {
        shape: "pairs",
        label: "Ranking movement",
        rows: rows.map((r) => ({ label: r.keyword, from: r.from, to: r.to })),
        thenLabel: day(data.previous.at),
        nowLabel: day(data.current.at),
        lowerIsBetter: true,
        line: page1 ? { value: 10.5, label: "page 1 ends" } : undefined,
      },
    };
  }
  const points = reverse(data.runs)
    .slice(-12)
    .map((run) => ({ label: day(run.at), value: stats(data, run).average }));
  if (points.filter((p) => p.value !== null).length < 2)
    return empty("The trend needs at least two rank checks.");
  return {
    resolved,
    data: {
      shape: "time",
      label: "Average position over time",
      lowerIsBetter: true,
      digits: 1,
      series: [{ name: ctx.brandName, color: SERIES_COLORS[0], points }],
    },
  };
}
