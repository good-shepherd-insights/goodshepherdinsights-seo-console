import {
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { byDate, capturedAt, projectId } from "./history-columns";

// One table per kind of provider data, filled by its writer in
// src/server/features/history whenever the data is fetched (app, SAM, agents
// or jobs). Rows are dated by captured_at and never overwritten, so each
// table is a queryable history. Tables keyed by a month (keyword volumes,
// backlink history) hold one row per month, which the latest report updates.
// Deleting a project keeps its rows (projects.deleted_at). Search data is
// here; links, business profiles and AI answers are in
// ./history-offsite.schema.ts. Keep in step with ../history.schema.ts.

// Labs domain overview, per domain and market.
export const domainSnapshots = pgTable(
  "domain_snapshots",
  {
    projectId: projectId(),
    domain: text("domain").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    organicTraffic: doublePrecision("organic_traffic"),
    organicKeywords: integer("organic_keywords"),
    organicTrafficValue: doublePrecision("organic_traffic_value"),
    organicTop1: integer("organic_top_1"),
    organicTop3: integer("organic_top_3"),
    organicTop10: integer("organic_top_10"),
    paidTraffic: doublePrecision("paid_traffic"),
    paidKeywords: integer("paid_keywords"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.domain,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("domain_snapshots", t),
  ],
);

// The keywords a domain ranks for, one row per keyword per fetch.
export const domainKeywordRankings = pgTable(
  "domain_keyword_rankings",
  {
    projectId: projectId(),
    domain: text("domain").notNull(),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    position: integer("position"),
    url: text("url"),
    searchVolume: integer("search_volume"),
    traffic: doublePrecision("traffic"),
    cpc: doublePrecision("cpc"),
    keywordDifficulty: integer("keyword_difficulty"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.domain,
        t.keyword,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("domain_keyword_rankings", t),
  ],
);

// A domain's pages by estimated organic traffic.
export const domainTopPages = pgTable(
  "domain_top_pages",
  {
    projectId: projectId(),
    domain: text("domain").notNull(),
    url: text("url").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    traffic: doublePrecision("traffic"),
    keywords: integer("keywords"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.domain,
        t.url,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("domain_top_pages", t),
  ],
);

// Keyword volume, cost and difficulty, one row per keyword per fetch.
export const keywordMetricsHistory = pgTable(
  "keyword_metrics_history",
  {
    projectId: projectId(),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull(),
    // "" for a country-wide figure, else the city or region DataForSEO scoped it to.
    locationName: text("location_name").notNull().default(""),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    searchVolume: integer("search_volume"),
    cpc: doublePrecision("cpc"),
    competition: doublePrecision("competition"),
    competitionLevel: text("competition_level"),
    keywordDifficulty: integer("keyword_difficulty"),
    intent: text("intent"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.keyword,
        t.locationCode,
        t.locationName,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("keyword_metrics_history", t),
  ],
);

// Google's search volume per keyword and month: one row per month, updated
// by later fetches; captured_at is the fetch that last reported it.
export const keywordMonthlyVolumes = pgTable(
  "keyword_monthly_volumes",
  {
    projectId: projectId(),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code").notNull(),
    locationName: text("location_name").notNull().default(""),
    languageCode: text("language_code").notNull(),
    month: text("month").notNull(),
    searchVolume: integer("search_volume"),
    capturedAt: capturedAt(),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.keyword,
        t.locationCode,
        t.locationName,
        t.languageCode,
        t.month,
      ],
    }),
    byDate("keyword_monthly_volumes", t),
  ],
);

// One Google results page as fetched; its results are serp_results rows.
export const serpSnapshots = pgTable(
  "serp_snapshots",
  {
    id: text("id").primaryKey(),
    projectId: projectId(),
    keyword: text("keyword").notNull(),
    locationCode: integer("location_code"),
    locationName: text("location_name"),
    languageCode: text("language_code"),
    device: text("device"),
    capturedAt: capturedAt(),
  },
  (t) => [
    index("serp_snapshots_keyword_idx").on(t.projectId, t.keyword),
    byDate("serp_snapshots", t),
  ],
);

export const serpResults = pgTable(
  "serp_results",
  {
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => serpSnapshots.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    type: text("type").notNull(),
    domain: text("domain"),
    url: text("url"),
    title: text("title"),
  },
  (t) => [primaryKey({ columns: [t.snapshotId, t.position] })],
);

// The domains competing on a set of keywords (one per line), per fetch.
export const serpCompetitors = pgTable(
  "serp_competitors",
  {
    projectId: projectId(),
    keywords: text("keywords").notNull(),
    domain: text("domain").notNull(),
    locationCode: integer("location_code").notNull(),
    languageCode: text("language_code").notNull(),
    capturedAt: capturedAt(),
    avgPosition: doublePrecision("avg_position"),
    medianPosition: doublePrecision("median_position"),
    visibility: doublePrecision("visibility"),
    traffic: doublePrecision("traffic"),
    keywordsCount: integer("keywords_count"),
  },
  (t) => [
    primaryKey({
      columns: [
        t.projectId,
        t.keywords,
        t.domain,
        t.locationCode,
        t.languageCode,
        t.capturedAt,
      ],
    }),
    byDate("serp_competitors", t),
  ],
);

// Google Maps results for a keyword and area, one row per place per fetch.
export const localSerpResults = pgTable(
  "local_serp_results",
  {
    projectId: projectId(),
    keyword: text("keyword").notNull(),
    area: text("area").notNull(),
    capturedAt: capturedAt(),
    rank: integer("rank").notNull(),
    cid: text("cid"),
    title: text("title"),
    domain: text("domain"),
    category: text("category"),
    rating: doublePrecision("rating"),
    reviewCount: integer("review_count"),
  },
  (t) => [
    primaryKey({
      columns: [t.projectId, t.keyword, t.area, t.capturedAt, t.rank],
    }),
    byDate("local_serp_results", t),
  ],
);

// Search Console URL inspections, one row per URL per inspection.
export const urlInspections = pgTable(
  "url_inspections",
  {
    projectId: projectId(),
    url: text("url").notNull(),
    capturedAt: capturedAt(),
    verdict: text("verdict"),
    coverageState: text("coverage_state"),
    indexingState: text("indexing_state"),
    pageFetchState: text("page_fetch_state"),
    robotsTxtState: text("robots_txt_state"),
    lastCrawlTime: text("last_crawl_time"),
    googleCanonical: text("google_canonical"),
    userCanonical: text("user_canonical"),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.url, t.capturedAt] }),
    byDate("url_inspections", t),
  ],
);
