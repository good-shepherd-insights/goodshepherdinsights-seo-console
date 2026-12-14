import { sort } from "remeda";
import { z } from "zod";
import { DashboardCacheService } from "./DashboardCacheService";
import {
  GscService,
  isExpectedGrantFailure,
  GscNotConnectedError,
} from "@/server/features/gsc/services/GscService";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { resolveDateRange } from "@/server/features/gsc/searchAnalytics";

const querySchema = z.object({
  query: z.string(),
  clicks: z.number(),
  impressions: z.number(),
  position: z.number(),
});
// Scrapers and AI tools send Google queries stuffed with operators like
// "-site:youtube.com -filetype:pdf". Each one is unique, so they keep showing
// up as new keywords even though no person searched them.
const SEARCH_OPERATOR =
  /(?:^|\s)-?(?:site|filetype|(?:all)?in(?:url|title|text)):\S/i;

const queriesSchema = z.object({
  connected: z.boolean(),
  hasSearchData: z.boolean(),
  rows: z.array(querySchema),
  startDate: z.string(),
  endDate: z.string(),
  baselineStartDate: z.string(),
});

async function getEmergingQueries(projectId: string, organizationId: string) {
  const { startDate, endDate } = resolveDateRange({ dateRange: "last_7_days" });
  const baselineEndDate = new Date(Date.parse(startDate) - 86400_000)
    .toISOString()
    .slice(0, 10);
  const baselineStartDate = new Date(Date.parse(startDate) - 28 * 86400_000)
    .toISOString()
    .slice(0, 10);
  const connection = await GscConnectionRepository.getByProjectId(projectId);
  if (!connection) {
    return {
      value: {
        connected: false,
        hasSearchData: false,
        rows: [],
        startDate,
        endDate,
        baselineStartDate,
      },
      fetchedAt: new Date().toISOString(),
      stale: false,
      refreshError: null,
    };
  }
  return DashboardCacheService.readThrough({
    namespace: DashboardCacheService.gscNamespace(
      projectId,
      "emerging-queries",
    ),
    organizationId,
    params: {
      projectId,
      siteUrl: connection.siteUrl,
      accountId: connection.gscAccountId,
      updatedAt: connection.updatedAt,
      comparison: "verified-v4",
    },
    schema: queriesSchema,
    maxAgeMs: 86400_000,
    shouldCache: (value) => value.connected,
    load: async () => {
      try {
        const [recent, baseline] = await Promise.all([
          GscService.getPerformance({
            projectId,
            startDate,
            endDate,
            dimensions: ["query"],
            rowLimit: 25000,
            dataState: "final",
          }),
          GscService.getPerformance({
            projectId,
            startDate: baselineStartDate,
            endDate: baselineEndDate,
            dimensions: ["query"],
            rowLimit: 25000,
            dataState: "final",
          }),
        ]);
        const seen = new Set(baseline.rows.map((row) => row.keys?.[0]));
        const observed = recent.rows
          .filter(
            (row) =>
              row.keys?.[0] &&
              row.impressions >= 10 &&
              !seen.has(row.keys[0]) &&
              !SEARCH_OPERATOR.test(row.keys[0]),
          )
          .map((row) => ({
            query: row.keys![0],
            clicks: row.clicks,
            impressions: row.impressions,
            position: row.position ?? 0,
          }));
        const rows = sort(
          observed,
          (a, b) => b.impressions - a.impressions,
        ).slice(0, 25);
        // A full baseline page may omit older low-click queries. Verify each
        // candidate directly rather than presenting pagination gaps as growth.
        const verified: typeof rows = [];
        if (baseline.rows.length === 25000) {
          for (let offset = 0; offset < rows.length; offset += 5) {
            const batch = rows.slice(offset, offset + 5);
            const history = await Promise.all(
              batch.map((row) =>
                GscService.getPerformance({
                  projectId,
                  startDate: baselineStartDate,
                  endDate: baselineEndDate,
                  dimensions: ["query"],
                  filters: [
                    {
                      dimension: "query",
                      operator: "equals",
                      expression: row.query,
                    },
                  ],
                  rowLimit: 1,
                  dataState: "final",
                }),
              ),
            );
            batch.forEach((row, index) => {
              if (
                !history[index].rows.some(
                  (previous) => previous.impressions > 0,
                )
              )
                verified.push(row);
            });
          }
        } else verified.push(...rows);
        return {
          connected: true,
          hasSearchData: recent.rows.length > 0,
          rows: verified,
          startDate,
          endDate,
          baselineStartDate,
        };
      } catch (error) {
        if (
          error instanceof GscNotConnectedError ||
          isExpectedGrantFailure(error)
        )
          return {
            connected: false,
            hasSearchData: false,
            rows: [],
            startDate,
            endDate,
            baselineStartDate,
          };
        throw error;
      }
    },
  });
}

/**
 * The dashboard's last stored backlink results, however old: each table and
 * the new referring domains, or null where none was ever fetched. Reads the
 * cache only, so it never calls DataForSEO or uses credits.
 */
export const DashboardSiteService = {
  getEmergingQueries,
};
