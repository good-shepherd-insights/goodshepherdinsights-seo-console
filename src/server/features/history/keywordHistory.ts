import { sql } from "drizzle-orm";
import { sortBy, uniqueBy } from "remeda";
import { insertRows } from "@/db/runBatch";
import {
  domainKeywordRankings,
  domainSnapshots,
  domainTopPages,
  keywordMetricsHistory,
  keywordMonthlyVolumes,
  serpCompetitors,
} from "@/db/schema";
import {
  normalizeAdsKeyword,
  normalizeKeywordOverview,
  type KeywordMetricRow,
} from "@/server/lib/dataforseo/keyword-metrics";
import type {
  DomainRankedKeywordItem,
  LabsKeywordDataItem,
  RelevantPagesItem,
} from "@/server/lib/dataforseo/labs";
import type { AdsKeywordItem } from "@/server/lib/dataforseo/google-ads";
import { int, now, num, read, str, type Market } from "./fields";

type KeywordMarket = Market & { locationName?: string };

export async function keepDomainOverview(
  projectId: string,
  input: Market & { target: string },
  items: { metrics?: unknown }[],
) {
  const organic = read(items[0], "metrics", "organic");
  const paid = read(items[0], "metrics", "paid");
  if (organic === undefined) return;
  const top3 =
    (int(read(organic, "pos_1")) ?? 0) + (int(read(organic, "pos_2_3")) ?? 0);
  const row = {
    projectId,
    domain: input.target,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    capturedAt: now(),
    organicTraffic: num(read(organic, "etv")),
    organicKeywords: int(read(organic, "count")),
    organicTrafficValue: num(read(organic, "estimated_paid_traffic_cost")),
    organicTop1: int(read(organic, "pos_1")),
    organicTop3: top3,
    organicTop10: top3 + (int(read(organic, "pos_4_10")) ?? 0),
    paidTraffic: num(read(paid, "etv")),
    paidKeywords: int(read(paid, "count")),
  };
  await insertRows([row], (tx, rows) =>
    tx.insert(domainSnapshots).values(rows).onConflictDoNothing(),
  );
}

export async function keepRankedKeywords(
  projectId: string,
  input: Market & { target: string },
  page: { items: DomainRankedKeywordItem[] },
) {
  const capturedAt = now();
  const rows = page.items.flatMap((item) => {
    const keyword = item.keyword_data?.keyword ?? item.keyword;
    if (!keyword) return [];
    const serp = item.ranked_serp_element;
    const serpItem = serp?.serp_item;
    return [
      {
        projectId,
        domain: input.target,
        keyword,
        locationCode: input.locationCode,
        languageCode: input.languageCode,
        capturedAt,
        position: int(serpItem?.rank_absolute ?? serp?.rank_absolute),
        url: str(serpItem?.url ?? serp?.url),
        searchVolume: int(item.keyword_data?.keyword_info?.search_volume),
        traffic: num(serpItem?.etv ?? serp?.etv),
        cpc: num(item.keyword_data?.keyword_info?.cpc),
        keywordDifficulty: int(
          item.keyword_data?.keyword_properties?.keyword_difficulty,
        ),
      },
    ];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(domainKeywordRankings).values(chunk).onConflictDoNothing(),
  );
}

export async function keepTopPages(
  projectId: string,
  input: Market & { target: string },
  page: { items: RelevantPagesItem[] },
) {
  const capturedAt = now();
  const rows = page.items.flatMap((item) =>
    item.page_address
      ? [
          {
            projectId,
            domain: input.target,
            url: item.page_address,
            locationCode: input.locationCode,
            languageCode: input.languageCode,
            capturedAt,
            traffic: num(item.metrics?.organic?.etv),
            keywords: int(item.metrics?.organic?.count),
          },
        ]
      : [],
  );
  await insertRows(rows, (tx, chunk) =>
    tx.insert(domainTopPages).values(chunk).onConflictDoNothing(),
  );
}

async function keepKeywordMetrics(
  projectId: string,
  market: KeywordMarket,
  metrics: KeywordMetricRow[],
) {
  const base = {
    projectId,
    locationCode: market.locationCode,
    locationName: market.locationName ?? "",
    languageCode: market.languageCode,
    capturedAt: now(),
  };
  await insertRows(
    metrics.map((row) => ({
      ...base,
      keyword: row.keyword,
      searchVolume: row.searchVolume,
      cpc: row.cpc,
      competition: row.competition,
      competitionLevel: row.competitionLevel,
      keywordDifficulty: row.keywordDifficulty,
      intent: row.intent,
    })),
    (tx, chunk) =>
      tx.insert(keywordMetricsHistory).values(chunk).onConflictDoNothing(),
  );
  // One row per keyword and month: a later report of a month replaces it.
  const months = metrics.flatMap((row) =>
    row.monthlySearches
      .filter((entry) => entry.year > 0 && entry.month > 0)
      .map((entry) => ({
        ...base,
        keyword: row.keyword,
        month: `${entry.year}-${String(entry.month).padStart(2, "0")}`,
        searchVolume: entry.searchVolume,
      })),
  );
  // Postgres refuses an upsert that names one key twice; drop repeats first.
  const uniqueMonths = uniqueBy(
    months,
    (row) => `${row.keyword}\n${row.month}`,
  );
  await insertRows(uniqueMonths, (tx, chunk) =>
    tx
      .insert(keywordMonthlyVolumes)
      .values(chunk)
      .onConflictDoUpdate({
        target: [
          keywordMonthlyVolumes.projectId,
          keywordMonthlyVolumes.keyword,
          keywordMonthlyVolumes.locationCode,
          keywordMonthlyVolumes.locationName,
          keywordMonthlyVolumes.languageCode,
          keywordMonthlyVolumes.month,
        ],
        set: {
          searchVolume: sql`excluded.search_volume`,
          capturedAt: sql`excluded.captured_at`,
        },
      }),
  );
}

/** Labs keyword items: overview, suggestions and ideas share this shape. */
export async function keepLabsKeywords(
  projectId: string,
  input: Market,
  items: LabsKeywordDataItem[],
) {
  await keepKeywordMetrics(
    projectId,
    input,
    items.flatMap((item) =>
      item.keyword ? [normalizeKeywordOverview(item, item.keyword)] : [],
    ),
  );
}

/** related_keywords wraps each keyword's data one level deeper. */
export async function keepRelatedKeywords(
  projectId: string,
  input: Market,
  items: { keyword_data?: LabsKeywordDataItem | null }[],
) {
  await keepLabsKeywords(
    projectId,
    input,
    items.flatMap((item) => (item.keyword_data ? [item.keyword_data] : [])),
  );
}

export async function keepAdsKeywords(
  projectId: string,
  input: KeywordMarket,
  items: AdsKeywordItem[],
) {
  await keepKeywordMetrics(
    projectId,
    input,
    items.flatMap((item) =>
      item.keyword ? [normalizeAdsKeyword(item, item.keyword)] : [],
    ),
  );
}

/** The domains competing on a keyword set, keyed by the sorted set. */
export async function keepSerpCompetitors(
  projectId: string,
  input: Market & { keywords: string[] },
  items: Record<string, unknown>[],
) {
  const capturedAt = now();
  const keywords = sortBy(input.keywords, (keyword) => keyword).join("\n");
  const rows = items.flatMap((item) => {
    const domain = str(item.domain);
    return domain
      ? [
          {
            projectId,
            keywords,
            domain,
            locationCode: input.locationCode,
            languageCode: input.languageCode,
            capturedAt,
            avgPosition: num(item.avg_position),
            medianPosition: num(item.median_position),
            visibility: num(item.visibility),
            traffic: num(item.etv),
            keywordsCount: int(item.keywords_count),
          },
        ]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(serpCompetitors).values(chunk).onConflictDoNothing(),
  );
}
