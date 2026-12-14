/* eslint-disable max-lines -- every Search Console report block source stays in one file */
import { sortBy } from "remeda";
import { GscService } from "@/server/features/gsc/services/GscService";
import type {
  ChartRead,
  ChartResult,
} from "@/server/features/reports/blocks/chartData";
import {
  compact,
  day,
  fullDay,
  num,
  pathOf,
  pct,
} from "@/server/features/reports/blocks/format";
import {
  LineChart,
  SERIES_COLORS,
  STATUS_COLORS,
  Table,
  Tiles,
  type Part,
  type Series,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  notConnected,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Search Console blocks. Search Console is read live from Google for each
 * report (free), the last 28 days against the 28 days before.
 */

const NOT_CONNECTED =
  "Connect Google Search Console to show clicks and searches from Google.";
const DAYS = 28;

type Row = {
  keys?: string[];
  clicks: number;
  impressions: number;
  ctr?: number;
  position?: number;
};
type Totals = {
  clicks: number;
  impressions: number;
  ctr: number | null;
  position: number | null;
};

type GscData = {
  from: string;
  to: string;
  previousFrom: string;
  daily: { date: string; clicks: number; impressions: number }[];
  current: Totals;
  previous: Totals | null;
  queries: (Row & { query: string })[];
  pages: (Row & { page: string })[];
  devices: { device: string; clicks: number }[];
};

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const shift = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
};

function total(rows: Row[]): Totals {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const weighted = rows.reduce(
    (sum, row) => sum + (row.position ?? 0) * row.impressions,
    0,
  );
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : null,
    position: impressions ? weighted / impressions : null,
  };
}

/** Null when Search Console isn't connected; throws when Google refuses. */
async function readGsc(ctx: ReportContext): Promise<GscData | null> {
  return ctx.once("gsc", async () => {
    const connection = await GscService.getConnection(ctx.project.id).catch(
      () => null,
    );
    if (!connection) return null;
    const projectId = ctx.project.id;
    const daily = await GscService.getPerformance({
      projectId,
      dateRange: "last_3_months",
      dimensions: ["date"],
      rowLimit: 200,
    });
    const days = sortBy(
      daily.rows.flatMap((row) =>
        row.keys?.[0]
          ? [
              {
                date: row.keys[0],
                clicks: row.clicks,
                impressions: row.impressions,
                position: row.position,
              },
            ]
          : [],
      ),
      [(row) => row.date, "asc"],
    );
    const to = days.at(-1)?.date ?? daily.request.endDate;
    const from = shift(to, -(DAYS - 1));
    const previousFrom = shift(from, -DAYS);
    const inRange = (a: string, b: string) =>
      days.filter((row) => row.date >= a && row.date <= b);
    const [queries, pages, devices] = await Promise.all([
      GscService.getPerformance({
        projectId,
        startDate: from,
        endDate: to,
        dimensions: ["query"],
        rowLimit: 1000,
      }),
      GscService.getPerformance({
        projectId,
        startDate: from,
        endDate: to,
        dimensions: ["page"],
        rowLimit: 200,
      }),
      GscService.getPerformance({
        projectId,
        startDate: from,
        endDate: to,
        dimensions: ["device"],
      }),
    ]);
    const before = inRange(previousFrom, shift(from, -1));
    return {
      from,
      to,
      previousFrom,
      daily: inRange(from, to),
      current: total(inRange(from, to)),
      previous: before.length >= DAYS - 3 ? total(before) : null,
      queries: queries.rows.flatMap((row) =>
        row.keys?.[0] ? [{ ...row, query: row.keys[0] }] : [],
      ),
      pages: pages.rows.flatMap((row) =>
        row.keys?.[0] ? [{ ...row, page: row.keys[0] }] : [],
      ),
      devices: devices.rows.flatMap((row) =>
        row.keys?.[0] ? [{ device: row.keys[0], clicks: row.clicks }] : [],
      ),
    };
  });
}

function base(data: GscData): Resolved {
  const { current: now, previous: then } = data;
  const was = (value: number | null, digits = 0, format = num) =>
    then && value !== null ? ` (was ${format(value, digits)})` : "";
  return {
    state: "ready",
    date: `${data.to}T00:00:00Z`,
    facts: [
      `Google Search Console, ${fullDay(data.from)} to ${fullDay(data.to)}: ${num(now.clicks)} clicks${was(then?.clicks ?? null)}, ${num(now.impressions)} times shown${was(then?.impressions ?? null)}.`,
      now.ctr !== null
        ? `Click rate ${pct(now.ctr)}${then?.ctr != null ? ` (was ${pct(then.ctr)})` : ""}.`
        : "",
      now.position !== null
        ? `Average position in Search Console ${num(now.position, 1)}${then?.position != null ? ` (was ${num(then.position, 1)})` : ""}.`
        : "",
      ...sortBy(data.queries, [(row) => row.clicks, "desc"])
        .slice(0, 10)
        .map(
          (row) =>
            `Search "${row.query}": ${num(row.clicks)} clicks, shown ${num(row.impressions)} times${row.position ? `, position ${num(row.position, 1)}` : ""}.`,
        ),
    ].filter(Boolean),
    headline: [
      {
        value: compact(now.clicks),
        label: then
          ? `clicks from Google, ${now.clicks >= then.clicks ? "up" : "down"} from ${compact(then.clicks)}`
          : "clicks from Google",
      },
    ],
    method: {
      label: "Search Console",
      detail: `Google Search Console · ${day(data.from)} to ${fullDay(data.to)}${data.previous ? ` vs the ${DAYS} days before` : ""}`,
    },
  };
}

async function withGsc(
  ctx: ReportContext,
  draw: (data: GscData, resolved: Resolved) => Resolved | Promise<Resolved>,
): Promise<Resolved> {
  let data: GscData | null;
  try {
    data = await readGsc(ctx);
  } catch (error) {
    console.error("report-block.gsc failed:", error);
    return notConnected(
      "Search Console couldn't be read. Reconnect Google in the project's settings.",
    );
  }
  if (!data) return notConnected(NOT_CONNECTED);
  if (data.current.impressions === 0)
    return empty("Search Console has no searches for this site yet.");
  return await draw(data, base(data));
}

function change(
  now: number | null,
  then: number | null | undefined,
  opts: { lowerIsBetter?: boolean; digits?: number; asPct?: boolean } = {},
) {
  if (now === null || then === null || then === undefined) return undefined;
  if (now === then) return { rest: "Same as the 28 days before" };
  const better = opts.lowerIsBetter ? now < then : now > then;
  const diff = Math.abs(now - then);
  const lead = opts.asPct
    ? `${now > then ? "+" : "−"}${num(diff * 100, 1)} pts`
    : opts.lowerIsBetter
      ? `${num(diff, opts.digits ?? 0)} ${better ? "better" : "worse"}`
      : then > 0
        ? `${now > then ? "+" : "−"}${num((diff / then) * 100)}%`
        : `+${num(diff)}`;
  return {
    lead,
    tone: better ? ("up" as const) : ("down" as const),
    rest: "vs 28 days before",
  };
}

export function gscKpis(block: ReportBlock, ctx: ReportContext) {
  return withGsc(ctx, (data, resolved) => {
    const { current: now, previous: then } = data;
    const all: Record<string, Tile> = {
      clicks: {
        label: "Clicks from Google",
        value: compact(now.clicks),
        change: change(now.clicks, then?.clicks),
      },
      impressions: {
        label: "Times shown",
        value: compact(now.impressions),
        change: change(now.impressions, then?.impressions),
      },
      ctr: {
        label: "Click rate",
        value: now.ctr === null ? null : pct(now.ctr),
        change: change(now.ctr, then?.ctr, { asPct: true }),
      },
      position: {
        label: "Average position",
        value: now.position === null ? null : num(now.position, 1),
        change: change(now.position, then?.position, {
          lowerIsBetter: true,
          digits: 1,
        }),
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["clicks", "impressions", "ctr", "position"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return {
      ...resolved,
      bare: !block.title,
      caption: `Last ${DAYS} days`,
      body: <Tiles tiles={tiles} />,
    };
  });
}

function gscClickSeries(data: GscData): Series[] {
  return [
    {
      name: "Clicks",
      color: SERIES_COLORS[0],
      points: data.daily.map((row) => ({
        label: day(`${row.date}T00:00:00Z`),
        value: row.clicks,
      })),
    },
  ];
}

function gscDeviceParts(data: GscData): Part[] {
  const names: Record<string, string> = {
    MOBILE: "Mobile",
    DESKTOP: "Computer",
    TABLET: "Tablet",
  };
  return sortBy(data.devices, [(row) => row.clicks, "desc"]).map((row, i) => ({
    label: names[row.device] ?? row.device,
    value: row.clicks,
    color: SERIES_COLORS[i] ?? "#9a9a9a",
  }));
}

export function gscTrend(_block: ReportBlock, ctx: ReportContext) {
  return withGsc(ctx, (data, resolved) => {
    return {
      ...resolved,
      title: "Clicks from Google by day",
      caption: `${day(data.from)} to ${day(data.to)}`,
      body: (
        <LineChart
          label="Clicks from Google by day"
          series={gscClickSeries(data)}
          format={(v) => num(v)}
        />
      ),
    };
  });
}

export function gscQueries(block: ReportBlock, ctx: ReportContext) {
  return withGsc(ctx, (data, resolved) => {
    const rows = sortBy(
      data.queries,
      [(row) => row.clicks, "desc"],
      [(row) => row.impressions, "desc"],
    );
    const limit = block.options?.limit ?? 15;
    const cut = rows.length > limit;
    const table = (list: typeof rows) => (
      <Table
        rows={list}
        columns={[
          { header: "Search", cell: (row) => row.query },
          {
            header: "Clicks",
            right: true,
            cell: (row) => <b>{num(row.clicks)}</b>,
          },
          { header: "Shown", right: true, cell: (row) => num(row.impressions) },
          {
            header: "Position",
            right: true,
            cell: (row) => (row.position ? num(row.position, 1) : "–"),
          },
        ]}
      />
    );
    return {
      ...resolved,
      title: "Top searches",
      caption: `Last ${DAYS} days · most clicks first`,
      splits: true,
      state: cut ? "partial" : resolved.state,
      partial: cut
        ? `Showing ${limit} of ${rows.length}, most clicks first.`
        : undefined,
      appendix:
        cut && block.options?.appendix !== false
          ? {
              title: block.title || "Top searches",
              caption: `All ${rows.length} searches`,
              body: table(rows),
            }
          : undefined,
      body: table(cut ? rows.slice(0, limit) : rows),
    };
  });
}

export function gscStriking(block: ReportBlock, ctx: ReportContext) {
  return withGsc(ctx, (data, resolved) => {
    const rows = sortBy(
      data.queries.filter(
        (row) =>
          row.position !== undefined &&
          row.position > 8 &&
          row.position <= 20 &&
          row.impressions >= 20,
      ),
      [(row) => row.impressions, "desc"],
    ).slice(0, block.options?.limit ?? 10);
    if (rows.length === 0)
      return empty("No searches sit just past page 1 right now.");
    return {
      ...resolved,
      title: "Just past page 1",
      caption: "Positions 9 to 20 · most shown first",
      facts: [
        ...(resolved.facts ?? []),
        ...rows.map(
          (row) =>
            `Near page 1: "${row.query}" at position ${num(row.position ?? 0, 1)}, shown ${num(row.impressions)} times.`,
        ),
      ],
      body: (
        <Table
          rows={rows}
          columns={[
            { header: "Search", cell: (row) => row.query },
            {
              header: "Shown",
              right: true,
              cell: (row) => num(row.impressions),
            },
            { header: "Clicks", right: true, cell: (row) => num(row.clicks) },
            {
              header: "Position",
              right: true,
              cell: (row) => <b>{num(row.position ?? 0, 1)}</b>,
            },
          ]}
        />
      ),
    };
  });
}

/** Whether Google can show the pages that get the most clicks (free URL Inspection). */
export function indexStatus(block: ReportBlock, ctx: ReportContext) {
  return withGsc(ctx, async (data, resolved) => {
    const limit = Math.min(block.options?.limit ?? 10, 20);
    const urls = sortBy(data.pages, [(row) => row.clicks, "desc"])
      .slice(0, limit)
      .map((row) => row.page);
    if (urls.length === 0)
      return empty("Search Console lists no pages for this site yet.");
    const inspected = await ctx.once(`gsc:inspect:${limit}`, () =>
      GscService.inspectUrls({ projectId: ctx.project.id, urls }),
    );
    const rows = inspected.results.map((item) => ({
      url: item.url,
      verdict: item.result?.indexStatusResult?.verdict ?? null,
      coverage:
        item.result?.indexStatusResult?.coverageState ??
        item.error ??
        "Not checked",
      crawled: item.result?.indexStatusResult?.lastCrawlTime ?? null,
    }));
    const passing = rows.filter((row) => row.verdict === "PASS").length;
    return {
      ...resolved,
      title: "Can Google show these pages?",
      caption: `${passing} of ${rows.length} indexed`,
      facts: [
        ...(resolved.facts ?? []),
        `Index check of the ${rows.length} pages with the most clicks: ${passing} are in Google's index.`,
      ],
      body: (
        <ul className="lst2">
          {rows.map((row) => (
            <li key={row.url}>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  color: "inherit",
                  fontSize: "inherit",
                }}
              >
                <i
                  className="dot"
                  style={{
                    background:
                      row.verdict === "PASS"
                        ? STATUS_COLORS.good
                        : row.verdict === "FAIL"
                          ? STATUS_COLORS.fix
                          : STATUS_COLORS.room,
                  }}
                />
                {pathOf(row.url)}
              </span>
              <span>
                {row.coverage}
                {row.crawled ? ` · crawled ${day(row.crawled)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      ),
    };
  });
}

/** Chart kit: clicks by day, or clicks by device, last 28 days. */
export async function gscChart(
  ctx: ReportContext,
  metric: "clicks" | "devices",
): Promise<ChartResult> {
  let chart: ChartRead | null = null;
  const result = await withGsc(ctx, (data, resolved) => {
    if (metric === "clicks") {
      chart = {
        resolved,
        data: {
          shape: "time",
          label: "Clicks from Google by day",
          series: gscClickSeries(data),
        },
      };
      return resolved;
    }
    const parts = gscDeviceParts(data);
    if (parts.length === 0)
      return empty("Search Console has no clicks by device yet.");
    chart = {
      resolved,
      data: {
        shape: "parts",
        rows: [{ label: `${day(data.from)} to ${day(data.to)}`, parts }],
      },
    };
    return resolved;
  });
  return chart ?? result;
}
