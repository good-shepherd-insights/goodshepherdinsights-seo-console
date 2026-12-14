import { sortBy } from "remeda";
import { z } from "zod";
import { backlinksOverviewSchema } from "@/server/features/backlinks/services/backlinksOverviewSchema";
import type { ChartResult } from "@/server/features/reports/blocks/chartData";
import {
  compact,
  day,
  daysBetween,
  fullDay,
  hostOf,
  monthYear,
  num,
} from "@/server/features/reports/blocks/format";
import {
  OTHERS_COLOR,
  SERIES_COLORS,
  Bars,
  Table,
  Tiles,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Backlink blocks: the newest saved Backlinks overview of the site and of
 * each competitor, and the saved referring-domains list. Nothing is fetched
 * or billed here; a site that was never looked up has no block.
 */

const NO_BACKLINKS =
  "No backlink check yet. Open Backlinks for this site and Waypoint saves what it finds.";
const STALE_DAYS = 60;

type Overview = z.infer<typeof backlinksOverviewSchema>;

const referringDomainsPage = z.object({
  rows: z.array(
    z.object({
      domain: z.string().nullable(),
      backlinks: z.number().nullable(),
      rank: z.number().nullable(),
      firstSeen: z.string().nullable(),
    }),
  ),
  fetchedAt: z.string(),
});

export async function readOverviews(ctx: ReportContext) {
  return ctx.once("backlinks:overviews", async () => {
    const rows = await SavedResultRepository.listByKind(
      ctx.project.id,
      "backlinks_overview",
    );
    const newest = new Map<string, Overview>();
    for (const row of rows) {
      const parsed = backlinksOverviewSchema.safeParse(row.payload);
      if (!parsed.success) continue;
      const key = hostOf(parsed.data.displayTarget);
      if (!newest.has(key)) newest.set(key, parsed.data);
    }
    return newest;
  });
}

async function readBacklinks(ctx: ReportContext) {
  if (!ctx.project.domain) return null;
  const overviews = await readOverviews(ctx);
  const own = overviews.get(hostOf(ctx.project.domain));
  if (!own) return null;
  const rivals = ctx.competitors.flatMap((competitor) => {
    const saved = overviews.get(hostOf(competitor.domain));
    return saved
      ? [{ name: competitor.name || competitor.domain, overview: saved }]
      : [];
  });
  return { own, rivals };
}

type Data = NonNullable<Awaited<ReturnType<typeof readBacklinks>>>;

function base(data: Data, ctx: ReportContext): Resolved {
  const s = data.own.summary;
  return {
    state:
      daysBetween(data.own.fetchedAt, ctx.now) > STALE_DAYS ? "stale" : "ready",
    date: data.own.fetchedAt,
    facts: [
      `Backlinks for ${data.own.displayTarget}, looked up ${fullDay(data.own.fetchedAt)}: ${s.referringDomains !== null ? `${num(s.referringDomains)} sites link to it` : ""}${s.backlinks !== null ? `, ${num(s.backlinks)} links in all` : ""}.`,
      s.newReferringDomains !== null || s.lostReferringDomains !== null
        ? `New linking sites: ${num(s.newReferringDomains ?? 0)}. Lost linking sites: ${num(s.lostReferringDomains ?? 0)}.`
        : "",
      s.brokenBacklinks
        ? `Links pointing to broken pages: ${num(s.brokenBacklinks)}.`
        : "",
      ...data.rivals.map(
        (rival) =>
          `${rival.name}: ${num(rival.overview.summary.referringDomains ?? 0)} linking sites (looked up ${fullDay(rival.overview.fetchedAt)}).`,
      ),
    ].filter(Boolean),
    headline:
      s.referringDomains !== null
        ? [{ value: compact(s.referringDomains), label: "sites link to you" }]
        : [],
    method: {
      label: "Backlinks",
      detail: `Backlinks overview · looked up ${fullDay(data.own.fetchedAt)}`,
    },
  };
}

async function withBacklinks(
  ctx: ReportContext,
  draw: (data: Data, resolved: Resolved) => Resolved | Promise<Resolved>,
): Promise<Resolved> {
  const data = await readBacklinks(ctx);
  if (!data) return empty(NO_BACKLINKS);
  return draw(data, base(data, ctx));
}

export function backlinksKpis(block: ReportBlock, ctx: ReportContext) {
  return withBacklinks(ctx, (data, resolved) => {
    const s = data.own.summary;
    const value = (v: number | null) => (v === null ? null : compact(v));
    const all: Record<string, Tile> = {
      domains: {
        label: "Sites linking to you",
        value: value(s.referringDomains),
        change:
          s.newReferringDomains !== null
            ? {
                lead: `+${num(s.newReferringDomains)}`,
                tone: "up",
                rest: `new, ${num(s.lostReferringDomains ?? 0)} lost`,
              }
            : undefined,
      },
      backlinks: { label: "Links in all", value: value(s.backlinks) },
      rank: { label: "Link strength", value: value(s.rank), unit: "of 1,000" },
      spam: {
        label: "Spam score",
        value: s.backlinksSpamScore === null ? null : num(s.backlinksSpamScore),
        unit: "of 100",
        status:
          s.backlinksSpamScore === null
            ? undefined
            : s.backlinksSpamScore < 30
              ? "good"
              : s.backlinksSpamScore < 60
                ? "room"
                : "fix",
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["domains", "backlinks", "rank", "spam"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return { ...resolved, bare: !block.title, body: <Tiles tiles={tiles} /> };
  });
}

function compareRows(data: Data, ctx: ReportContext) {
  return sortBy(
    [
      {
        label: ctx.brandName,
        value: data.own.summary.referringDomains ?? 0,
        color: SERIES_COLORS[0],
        me: true,
      },
      ...data.rivals.slice(0, 3).map((rival, i) => ({
        label: rival.name,
        value: rival.overview.summary.referringDomains ?? 0,
        color: SERIES_COLORS[i + 1] ?? OTHERS_COLOR,
        me: false,
      })),
    ],
    [(row) => row.value, "desc"],
  );
}

export function backlinksCompare(_block: ReportBlock, ctx: ReportContext) {
  return withBacklinks(ctx, (data, resolved) => {
    if (data.rivals.length === 0)
      return empty(
        "Look up a competitor's backlinks to compare them with yours.",
      );
    return {
      ...resolved,
      title: "Sites linking to you and competitors",
      caption: "Linking sites",
      body: <Bars rows={compareRows(data, ctx)} />,
    };
  });
}

export function backlinksDomains(block: ReportBlock, ctx: ReportContext) {
  return withBacklinks(ctx, async (data, resolved) => {
    const saved = await ctx.once("backlinks:domains", async () => {
      const rows = await SavedResultRepository.listByKind(
        ctx.project.id,
        "referring_domains",
      );
      const own = ctx.project.domain ? hostOf(ctx.project.domain) : "";
      for (const row of rows) {
        if (hostOf(row.target) !== own) continue;
        const parsed = referringDomainsPage.safeParse(row.payload);
        if (parsed.success) return parsed.data;
      }
      return null;
    });
    if (!saved || saved.rows.length === 0)
      return empty(
        "Open Linking sites in Backlinks once and Waypoint saves the list.",
      );
    const rows = sortBy(saved.rows, [(row) => row.rank ?? 0, "desc"]).slice(
      0,
      block.options?.limit ?? 10,
    );
    return {
      ...resolved,
      date: saved.fetchedAt,
      title: "Strongest sites linking to you",
      caption: `Looked up ${day(saved.fetchedAt)}`,
      body: (
        <Table
          rows={rows}
          columns={[
            { header: "Site", cell: (row) => row.domain ?? "–" },
            {
              header: "Links",
              right: true,
              cell: (row) =>
                row.backlinks === null ? "–" : num(row.backlinks),
            },
            {
              header: "Strength",
              right: true,
              cell: (row) => (row.rank === null ? "–" : num(row.rank)),
            },
            {
              header: "First seen",
              right: true,
              cell: (row) => (row.firstSeen ? monthYear(row.firstSeen) : "–"),
            },
          ]}
        />
      ),
    };
  });
}

/** Chart kit: linking sites over time, or spam score buckets, or you vs competitors. */
export async function backlinksChart(
  ctx: ReportContext,
  metric: "domains" | "compare",
): Promise<ChartResult> {
  const data = await readBacklinks(ctx);
  if (!data) return empty(NO_BACKLINKS);
  const resolved = base(data, ctx);
  if (metric === "compare") {
    if (data.rivals.length === 0)
      return empty(
        "Look up a competitor's backlinks to compare them with yours.",
      );
    return {
      resolved,
      data: { shape: "values", rows: compareRows(data, ctx) },
    };
  }
  const points = sortBy(data.own.trends, [(row) => row.date, "asc"])
    .slice(-12)
    .map((row) => ({ label: day(row.date), value: row.referringDomains }));
  if (points.filter((p) => p.value !== null).length < 2)
    return empty("The backlink history has too few months to draw.");
  return {
    resolved,
    data: {
      shape: "time",
      label: "Sites linking to you",
      series: [{ name: ctx.brandName, color: SERIES_COLORS[0], points }],
    },
  };
}
