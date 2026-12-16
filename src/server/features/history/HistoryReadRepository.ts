import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lte,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkHistory,
  domainKeywordRankings,
  ga4Daily,
  gscDaily,
  keywordMonthlyVolumes,
} from "@/db/schema";

// Reads of the history tables (features/history writes them), always for one
// project, oldest first, at most `limit` rows. Text keys match case-blind.

const lower = (column: AnyColumn) => sql`lower(${column})`;
// Sums are bigint on Postgres, which arrives as a string.
const sum = (column: AnyColumn | SQL) =>
  sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);

async function keywordVolumes(input: {
  projectId: string;
  keywords: string[];
  locationCode?: number;
  languageCode?: string;
  limit: number;
}) {
  const t = keywordMonthlyVolumes;
  return db
    .select({
      keyword: t.keyword,
      locationCode: t.locationCode,
      locationName: t.locationName,
      languageCode: t.languageCode,
      month: t.month,
      searchVolume: t.searchVolume,
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        inArray(
          lower(t.keyword),
          input.keywords.map((keyword) => keyword.toLowerCase()),
        ),
        input.locationCode === undefined
          ? undefined
          : eq(t.locationCode, input.locationCode),
        input.languageCode === undefined
          ? undefined
          : eq(t.languageCode, input.languageCode),
      ),
    )
    .orderBy(asc(t.keyword), asc(t.locationName), asc(t.month))
    .limit(input.limit);
}

async function keywordRankings(input: {
  projectId: string;
  domain: string;
  keywords?: string[];
  since?: string;
  limit: number;
}) {
  const t = domainKeywordRankings;
  return db
    .select({
      keyword: t.keyword,
      locationCode: t.locationCode,
      languageCode: t.languageCode,
      capturedAt: t.capturedAt,
      position: t.position,
      url: t.url,
      searchVolume: t.searchVolume,
      traffic: t.traffic,
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        eq(lower(t.domain), input.domain.toLowerCase()),
        input.keywords
          ? inArray(
              lower(t.keyword),
              input.keywords.map((keyword) => keyword.toLowerCase()),
            )
          : undefined,
        input.since ? gte(t.capturedAt, input.since) : undefined,
      ),
    )
    .orderBy(asc(t.keyword), asc(t.capturedAt))
    .limit(input.limit);
}

async function backlinkMonths(input: { projectId: string; target: string }) {
  const t = backlinkHistory;
  return db
    .select({
      month: t.month,
      rank: t.rank,
      backlinks: t.backlinks,
      referringDomains: t.referringDomains,
      newBacklinks: t.newBacklinks,
      lostBacklinks: t.lostBacklinks,
      newReferringDomains: t.newReferringDomains,
      lostReferringDomains: t.lostReferringDomains,
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        eq(lower(t.target), input.target.toLowerCase()),
      ),
    )
    .orderBy(asc(t.month));
}

type DailyRange = {
  projectId: string;
  startDate: string;
  endDate: string;
  limit: number;
};

async function searchConsoleTotals(
  input: DailyRange & { groupBy: "date" | "page" | "query" },
) {
  const t = gscDaily;
  const key = { date: t.date, page: t.page, query: t.query }[input.groupBy];
  const clicks = sum(t.clicks);
  return db
    .select({
      key,
      clicks,
      impressions: sum(t.impressions),
      // Impression-weighted, as Search Console averages position.
      positionTimesImpressions: sum(sql`${t.position} * ${t.impressions}`),
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        gte(t.date, input.startDate),
        lte(t.date, input.endDate),
      ),
    )
    .groupBy(key)
    .orderBy(input.groupBy === "date" ? asc(key) : desc(clicks))
    .limit(input.limit);
}

async function analyticsTotals(
  input: DailyRange & { groupBy: "date" | "landingPage" },
) {
  const t = ga4Daily;
  const key = input.groupBy === "date" ? t.date : t.landingPage;
  const sessions = sum(t.sessions);
  return db
    .select({
      key,
      sessions,
      engagedSessions: sum(t.engagedSessions),
      keyEvents: sum(t.keyEvents),
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        gte(t.date, input.startDate),
        lte(t.date, input.endDate),
      ),
    )
    .groupBy(key)
    .orderBy(input.groupBy === "date" ? asc(key) : desc(sessions))
    .limit(input.limit);
}

/** Search Console totals per search and page, most clicks first. */
async function searchConsoleQueryPages(input: DailyRange) {
  const t = gscDaily;
  const clicks = sum(t.clicks);
  return db
    .select({
      query: t.query,
      page: t.page,
      clicks,
      impressions: sum(t.impressions),
      positionTimesImpressions: sum(sql`${t.position} * ${t.impressions}`),
    })
    .from(t)
    .where(
      and(
        eq(t.projectId, input.projectId),
        gte(t.date, input.startDate),
        lte(t.date, input.endDate),
      ),
    )
    .groupBy(t.query, t.page)
    .orderBy(desc(clicks))
    .limit(input.limit);
}

/** The last day saved for a project, per source; null before its first sync. */
async function lastSavedDays(projectId: string) {
  const [gsc] = await db
    .select({ day: sql<string | null>`max(${gscDaily.date})` })
    .from(gscDaily)
    .where(eq(gscDaily.projectId, projectId));
  const [ga4] = await db
    .select({ day: sql<string | null>`max(${ga4Daily.date})` })
    .from(ga4Daily)
    .where(eq(ga4Daily.projectId, projectId));
  return { gsc: gsc?.day ?? null, ga4: ga4?.day ?? null };
}

export const HistoryReadRepository = {
  searchConsoleQueryPages,
  lastSavedDays,
  keywordVolumes,
  keywordRankings,
  backlinkMonths,
  searchConsoleTotals,
  analyticsTotals,
};
