import { sortBy } from "remeda";
import { z } from "zod";
import type { ChartResult } from "@/server/features/reports/blocks/chartData";
import {
  compact,
  fullDay,
  hostOf,
  num,
} from "@/server/features/reports/blocks/format";
import {
  Bars,
  OTHERS_COLOR,
  SERIES_COLORS,
  Table,
} from "@/server/features/reports/blocks/kit";
import { readOverviews } from "@/server/features/reports/blocks/sources/backlinks";
import { localReviewsChart } from "@/server/features/reports/blocks/sources/local";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Competitor blocks: the newest saved Domain overview and Backlinks overview
 * of the site and of each competitor in the project's context. Nothing is
 * fetched or billed here.
 */

const NO_COMPETITORS =
  "Add competitors to the project, then open Domain overview for each, and Waypoint compares them here.";

const overviewSchema = z.object({
  domain: z.string(),
  organicTraffic: z.number().nullable(),
  organicKeywords: z.number().nullable(),
  fetchedAt: z.string(),
});

type Site = {
  name: string;
  domain: string;
  me: boolean;
  visits: number | null;
  keywords: number | null;
  linking: number | null;
  at: string | null;
};

async function readSites(ctx: ReportContext): Promise<Site[] | null> {
  if (!ctx.project.domain || ctx.competitors.length === 0) return null;
  const [rows, backlinks] = await Promise.all([
    ctx.once("domain:overviews", () =>
      SavedResultRepository.listByKind(ctx.project.id, "overview"),
    ),
    readOverviews(ctx),
  ]);
  const newest = new Map<string, z.infer<typeof overviewSchema>>();
  for (const row of rows) {
    const parsed = overviewSchema.safeParse(row.payload);
    if (!parsed.success) continue;
    const key = hostOf(parsed.data.domain);
    if (!newest.has(key)) newest.set(key, parsed.data);
  }
  const site = (name: string, domain: string, me: boolean): Site => {
    const key = hostOf(domain);
    const overview = newest.get(key);
    const links = backlinks.get(key);
    return {
      name,
      domain: key,
      me,
      visits: overview?.organicTraffic ?? null,
      keywords: overview?.organicKeywords ?? null,
      linking: links?.summary.referringDomains ?? null,
      at: overview?.fetchedAt ?? links?.fetchedAt ?? null,
    };
  };
  const sites = [
    site(ctx.brandName, ctx.project.domain, true),
    ...ctx.competitors.map((c) => site(c.name || c.domain, c.domain, false)),
  ];
  return sites.some((s) => !s.me && (s.visits !== null || s.linking !== null))
    ? sites
    : null;
}

function base(sites: Site[]): Resolved {
  const dates = sortBy(
    sites.flatMap((s) => (s.at ? [s.at] : [])),
    (at) => at,
  );
  const newest = dates.at(-1) ?? null;
  return {
    state: "ready",
    date: newest,
    facts: sites.map(
      (s) =>
        `${s.me ? "You" : s.name} (${s.domain}): ${s.visits !== null ? `about ${num(s.visits)} visits a month from Google` : "visits not looked up"}, ${s.keywords !== null ? `${num(s.keywords)} keywords on Google` : "keywords not looked up"}, ${s.linking !== null ? `${num(s.linking)} linking sites` : "links not looked up"}.`,
    ),
    method: {
      label: "Competitors",
      detail: `Domain overview and Backlinks overview, saved lookups${newest ? ` up to ${fullDay(newest)}` : ""}`,
    },
  };
}

const value = (v: number | null) => (v === null ? "–" : compact(v));

export async function competitorsTable(
  _block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const sites = await readSites(ctx);
  if (!sites) return empty(NO_COMPETITORS);
  return {
    ...base(sites),
    title: "You and your competitors",
    caption: "Estimates from Google results",
    body: (
      <Table<Site>
        rows={sortBy(sites, [(s) => s.visits ?? -1, "desc"])}
        me={(s) => s.me}
        columns={[
          { header: "Site", cell: (s) => (s.me ? <b>{s.name}</b> : s.name) },
          { header: "Visits/mo", right: true, cell: (s) => value(s.visits) },
          { header: "Keywords", right: true, cell: (s) => value(s.keywords) },
          {
            header: "Linking sites",
            right: true,
            cell: (s) => value(s.linking),
          },
        ]}
      />
    ),
  };
}

function bars(sites: Site[], pick: (s: Site) => number | null) {
  let other = 1;
  return sortBy(
    sites.flatMap((s) => {
      const v = pick(s);
      if (v === null) return [];
      return [
        {
          label: s.me ? `${s.name} (you)` : s.name,
          value: v,
          me: s.me,
          color: s.me
            ? SERIES_COLORS[0]
            : (SERIES_COLORS[other++] ?? OTHERS_COLOR),
        },
      ];
    }),
    [(row) => row.value, "desc"],
  );
}

const PICKS = {
  competitor_traffic: {
    title: "Visits a month from Google",
    pick: (s: Site) => s.visits,
  },
  competitor_domains: {
    title: "Sites linking to each",
    pick: (s: Site) => s.linking,
  },
} as const;

export async function competitorsBars(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  if (block.options?.metric === "competitor_reviews") {
    const chart = await localReviewsChart(ctx);
    if (!chart) return empty("Google reviews come from a Google Maps check.");
    return { ...chart.resolved, title: "Google reviews", body: chart.body };
  }
  const sites = await readSites(ctx);
  if (!sites) return empty(NO_COMPETITORS);
  const choice =
    block.options?.metric === "competitor_domains"
      ? PICKS.competitor_domains
      : PICKS.competitor_traffic;
  const rows = bars(sites, choice.pick);
  if (rows.length < 2) return empty(NO_COMPETITORS);
  return { ...base(sites), title: choice.title, body: <Bars rows={rows} /> };
}

export async function competitorsPositions(): Promise<Resolved> {
  return empty("Waypoint doesn't keep competitors' keyword positions yet.");
}

/** Chart kit: one number across you and your competitors. */
export async function competitorsChart(
  ctx: ReportContext,
  metric: "competitor_traffic" | "competitor_domains",
): Promise<ChartResult> {
  const sites = await readSites(ctx);
  if (!sites) return empty(NO_COMPETITORS);
  const rows = bars(sites, PICKS[metric].pick);
  if (rows.length < 2) return empty(NO_COMPETITORS);
  return { resolved: base(sites), data: { shape: "values", rows } };
}
