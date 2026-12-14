import { sortBy } from "remeda";
import type {
  ChartData,
  ChartResult,
} from "@/server/features/reports/blocks/chartData";
import {
  compact,
  day,
  daysBetween,
  fullDay,
  hostOf,
  num,
  pathOf,
} from "@/server/features/reports/blocks/format";
import {
  BAND_COLORS,
  Columns,
  OTHERS_COLOR,
  SERIES_COLORS,
  Table,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import type { ReportBlock } from "@/shared/report-blocks";
import type { KeywordResearchRow, SerpResultItem } from "@/types/keywords";

/*
 * Keyword research blocks: the project's saved Keyword research and Google
 * results lookups, newest first. Nothing is fetched or billed here.
 */

const NO_RESEARCH =
  "No keyword research yet. Search a topic in Keywords and Waypoint saves the results.";
const STALE_DAYS = 90;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const INTENT_WORD: Record<string, string> = {
  informational: "Looking to learn",
  commercial: "Comparing options",
  transactional: "Ready to buy",
  navigational: "Looking for a site",
  unknown: "Unclear",
};

type Research = {
  target: string;
  at: string;
  area: string | null;
  rows: KeywordResearchRow[];
};

async function readResearch(ctx: ReportContext): Promise<Research[]> {
  return ctx.once("keywords:research", async () => {
    const rows = await SavedResultRepository.listByKind(
      ctx.project.id,
      "keyword_research",
    );
    return rows.flatMap((row) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- saved keyword research payload; rows is checked below
      const payload = row.payload as { rows?: KeywordResearchRow[] } | null;
      return Array.isArray(payload?.rows) && payload.rows.length
        ? [
            {
              target: row.target,
              at: row.fetchedAt,
              area: row.locationName,
              rows: payload.rows,
            },
          ]
        : [];
    });
  });
}

/** The research for the block's keyword, else the newest. */
async function pickResearch(block: ReportBlock, ctx: ReportContext) {
  const all = await readResearch(ctx);
  const wanted = block.options?.keyword?.trim().toLowerCase();
  return (
    (wanted &&
      all.find((r) =>
        r.rows.some((row) => row.keyword.toLowerCase() === wanted),
      )) ||
    (wanted && all.find((r) => r.target.toLowerCase().includes(wanted))) ||
    all[0] ||
    null
  );
}

function base(research: Research, ctx: ReportContext): Resolved {
  const top = sortBy(research.rows, [
    (row) => row.searchVolume ?? 0,
    "desc",
  ]).slice(0, 12);
  return {
    state: daysBetween(research.at, ctx.now) > STALE_DAYS ? "stale" : "ready",
    date: research.at,
    facts: [
      `Keyword research for "${research.target}"${research.area ? ` in ${research.area}` : ""}, looked up ${fullDay(research.at)}: ${research.rows.length} keywords.`,
      ...top.map(
        (row) =>
          `"${row.keyword}": ${row.searchVolume !== null ? `${num(row.searchVolume)} searches a month` : "searches unknown"}${row.keywordDifficulty !== null ? `, difficulty ${num(row.keywordDifficulty)} of 100` : ""}.`,
      ),
    ],
    method: {
      label: "Keyword research",
      detail: `Keyword research · "${research.target}"${research.area ? ` · ${research.area}` : ""} · ${fullDay(research.at)}`,
    },
  };
}

export async function keywordTable(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const research = await pickResearch(block, ctx);
  if (!research) return empty(NO_RESEARCH);
  const rows = sortBy(research.rows, [(row) => row.searchVolume ?? -1, "desc"]);
  const limit = block.options?.limit ?? 20;
  const cut = rows.length > limit;
  const table = (list: KeywordResearchRow[]) => (
    <Table
      rows={list}
      columns={[
        { header: "Keyword", cell: (row) => row.keyword },
        {
          header: "Searches/mo",
          right: true,
          cell: (row) =>
            row.searchVolume === null ? (
              "–"
            ) : (
              <b>{compact(row.searchVolume)}</b>
            ),
        },
        {
          header: "Difficulty",
          right: true,
          cell: (row) =>
            row.keywordDifficulty === null ? "–" : num(row.keywordDifficulty),
        },
        { header: "People are", cell: (row) => INTENT_WORD[row.intent] ?? "–" },
      ]}
    />
  );
  return {
    ...base(research, ctx),
    title: `Keywords for "${research.target}"`,
    caption: "Most searched first",
    splits: true,
    state: cut ? "partial" : base(research, ctx).state,
    partial: cut
      ? `Showing ${limit} of ${rows.length}, most searched first.`
      : undefined,
    appendix:
      cut && block.options?.appendix !== false
        ? {
            title: `Every keyword for "${research.target}"`,
            caption: `${rows.length} keywords`,
            body: table(rows),
          }
        : undefined,
    body: table(cut ? rows.slice(0, limit) : rows),
  };
}

function seasonalityData(
  research: Research,
  keyword: string | undefined,
): { row: KeywordResearchRow; data: ChartData } | null {
  const wanted = keyword?.trim().toLowerCase();
  const row =
    (wanted && research.rows.find((r) => r.keyword.toLowerCase() === wanted)) ||
    sortBy(
      research.rows.filter((r) => r.trend.length >= 6),
      [(r) => r.searchVolume ?? 0, "desc"],
    )[0];
  if (!row || row.trend.length < 2) return null;
  const months = sortBy(row.trend, [(m) => m.year * 12 + m.month, "asc"]).slice(
    -12,
  );
  return {
    row,
    data: {
      shape: "time",
      label: `Monthly searches for "${row.keyword}"`,
      series: [
        {
          name: row.keyword,
          color: SERIES_COLORS[0],
          points: months.map((m) => ({
            label: MONTHS[m.month - 1] ?? "",
            value: m.searchVolume,
          })),
        },
      ],
    },
  };
}

export async function seasonality(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const research = await pickResearch(block, ctx);
  if (!research) return empty(NO_RESEARCH);
  const found = seasonalityData(research, block.options?.keyword);
  if (!found || found.data.shape !== "time")
    return empty("This keyword has no monthly searches saved.");
  const points = found.data.series[0]?.points ?? [];
  return {
    ...base(research, ctx),
    title: `Searches by month for "${found.row.keyword}"`,
    caption: "Last 12 months",
    body: (
      <Columns
        label={found.data.label}
        values={points.map((p) => ({ label: p.label, value: p.value ?? 0 }))}
        colors={[SERIES_COLORS[0]]}
      />
    ),
  };
}

export async function serp(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const saved = await ctx.once("keywords:serp", () =>
    SavedResultRepository.listByKind(ctx.project.id, "serp"),
  );
  const wanted = block.options?.keyword?.trim().toLowerCase();
  const row =
    (wanted && saved.find((r) => r.target.toLowerCase() === wanted)) ||
    saved[0];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- saved SERP payload, written by the SERP lookup
  const items = (row?.payload as { items?: SerpResultItem[] } | null)?.items;
  if (!row || !items?.length)
    return empty(
      "Look up a search's Google results in Keywords and Waypoint saves them.",
    );
  const own = ctx.project.domain ? hostOf(ctx.project.domain) : "";
  const top = sortBy(items, [(item) => item.rank, "asc"]).slice(0, 10);
  const mine = top.find((item) => hostOf(item.domain) === own);
  return {
    state: daysBetween(row.fetchedAt, ctx.now) > STALE_DAYS ? "stale" : "ready",
    date: row.fetchedAt,
    title: `Google results for "${row.target}"`,
    caption: `${row.locationName ? `${row.locationName} · ` : ""}${day(row.fetchedAt)}`,
    facts: [
      `Google's top 10 for "${row.target}" on ${fullDay(row.fetchedAt)}: ${top.map((item) => `${item.rank}. ${item.domain}`).join("; ")}.`,
      mine ? `You show at position ${mine.rank}.` : "You aren't in the top 10.",
    ],
    method: {
      label: "Google results",
      detail: `Google results lookup · "${row.target}" · ${fullDay(row.fetchedAt)}`,
    },
    body: (
      <Table
        rows={top}
        me={(item) => hostOf(item.domain) === own}
        columns={[
          { header: "#", cell: (item) => item.rank },
          { header: "Site", cell: (item) => item.domain },
          { header: "Page", cell: (item) => item.title || pathOf(item.url) },
        ]}
      />
    ),
  };
}

/** Chart kit: difficulty buckets, intent shares, or one keyword's months. */
export async function keywordsChart(
  block: ReportBlock,
  ctx: ReportContext,
  metric: "difficulty" | "intent" | "seasonality",
): Promise<ChartResult> {
  const research = await pickResearch(block, ctx);
  if (!research) return empty(NO_RESEARCH);
  const resolved = base(research, ctx);
  if (metric === "seasonality") {
    const found = seasonalityData(research, block.options?.keyword);
    return found
      ? { resolved, data: found.data }
      : empty("This keyword has no monthly searches saved.");
  }
  if (metric === "difficulty") {
    const scores = research.rows.flatMap((row) =>
      row.keywordDifficulty === null ? [] : [row.keywordDifficulty],
    );
    if (scores.length === 0)
      return empty("These keywords have no difficulty scores.");
    const bucket = (from: number, to: number) =>
      scores.filter((s) => s >= from && s <= to).length;
    return {
      resolved,
      data: {
        shape: "buckets",
        label: "Keyword difficulty",
        buckets: [
          {
            label: "Easy, 0 to 29",
            count: bucket(0, 29),
            color: BAND_COLORS[0],
          },
          {
            label: "Medium, 30 to 59",
            count: bucket(30, 59),
            color: BAND_COLORS[1],
          },
          {
            label: "Hard, 60 to 100",
            count: bucket(60, 100),
            color: BAND_COLORS[2],
          },
        ],
      },
    };
  }
  const counts = new Map<string, number>();
  for (const row of research.rows)
    counts.set(row.intent, (counts.get(row.intent) ?? 0) + 1);
  const parts = sortBy([...counts.entries()], [([, n]) => n, "desc"]).map(
    ([intent, n], i) => ({
      label: INTENT_WORD[intent] ?? intent,
      value: n,
      color: SERIES_COLORS[i] ?? OTHERS_COLOR,
    }),
  );
  return {
    resolved,
    data: { shape: "parts", rows: [{ label: `"${research.target}"`, parts }] },
  };
}
