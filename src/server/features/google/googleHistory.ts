import { GoogleHistoryRepository } from "@/server/features/google/googleHistoryQueries";
import { GscService } from "@/server/features/gsc/services/GscService";
import { GSC_API_MAX_ROW_LIMIT } from "@/server/features/gsc/searchAnalytics";
import { Ga4ReportingService } from "@/server/features/ga4/services/Ga4ReportingService";

const DAY_MS = 24 * 60 * 60 * 1000;
// Search Console keeps 16 months; the first sync takes all of it.
const GSC_BACKFILL_DAYS = 486;
// Google revises recent days, so each sync pulls these again.
const REVISED_DAYS = 3;
// Analytics is pulled one day per request, so the first sync goes back less.
const GA4_BACKFILL_DAYS = 30;
// Each run's window per project; a longer backfill continues the next day.
const MAX_WINDOW_DAYS = 90;
// The daily cron has 15 minutes for all its jobs.
const TIME_BUDGET_MS = 5 * 60 * 1000;

const day = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: string, days: number) =>
  day(new Date(Date.parse(date) + days * DAY_MS));

type SyncTarget = { projectId: string; syncedThrough: string | null };

/**
 * The days a project's next sync covers: from the last synced day (less the
 * revised days), or the backfill start before the first sync, to yesterday,
 * at most MAX_WINDOW_DAYS. The sync then records its end, so a long backfill
 * moves on each day even through stretches with no data.
 */
function syncWindow(
  syncedThrough: string | null,
  backfillDays: number,
  now: Date,
) {
  const end = day(new Date(now.getTime() - DAY_MS));
  const start = syncedThrough
    ? addDays(syncedThrough, -REVISED_DAYS)
    : addDays(end, -backfillDays);
  const last = addDays(start, MAX_WINDOW_DAYS - 1);
  return { start, end: last < end ? last : end };
}

async function syncGsc({ projectId, syncedThrough }: SyncTarget, now: Date) {
  const window = syncWindow(syncedThrough, GSC_BACKFILL_DAYS, now);
  const capturedAt = now.toISOString();
  // shortcut: pages through every row of the window; cap rows per run if a site outgrows the cron budget.
  for (let startRow = 0; ; startRow += GSC_API_MAX_ROW_LIMIT) {
    const { rows } = await GscService.getPerformance({
      projectId,
      dimensions: ["date", "page", "query"],
      startDate: window.start,
      endDate: window.end,
      rowLimit: GSC_API_MAX_ROW_LIMIT,
      startRow,
      dataState: "all",
    });
    await GoogleHistoryRepository.keepGscRows(
      rows.map((row) => ({
        projectId,
        date: row.keys?.[0] ?? "",
        page: row.keys?.[1] ?? "",
        query: row.keys?.[2] ?? "",
        clicks: row.clicks,
        impressions: row.impressions,
        ctr: row.ctr,
        position: row.position ?? 0,
        capturedAt,
      })),
    );
    if (rows.length < GSC_API_MAX_ROW_LIMIT) break;
  }
  await GoogleHistoryRepository.markGscSynced(projectId, window.end);
}

async function syncGa4({ projectId, syncedThrough }: SyncTarget, now: Date) {
  const window = syncWindow(syncedThrough, GA4_BACKFILL_DAYS, now);
  const capturedAt = now.toISOString();
  for (let date = window.start; date <= window.end; date = addDays(date, 1)) {
    for (let offset: number | null = 0; offset !== null; ) {
      const report = await Ga4ReportingService.runReport({
        projectId,
        kind: "landing_pages",
        startDate: date,
        endDate: date,
        limit: 1000,
        offset,
      });
      await GoogleHistoryRepository.keepGa4Rows(
        report.rows.map((row) => ({
          projectId,
          date,
          landingPage: `${row.hostName ?? ""}${row.landingPage ?? ""}`,
          sessions: Number(row.sessions ?? 0),
          activeUsers: Number(row.activeUsers ?? 0),
          engagedSessions: Number(row.engagedSessions ?? 0),
          keyEvents: Number(row.keyEvents ?? 0),
          capturedAt,
        })),
      );
      offset = report.pageInfo.nextOffset;
    }
  }
  await GoogleHistoryRepository.markGa4Synced(projectId, window.end);
}

/**
 * Daily cron body: keeps each connected project's Search Console and organic
 * Analytics numbers per day, so their history stays in Waypoint. One
 * project's failure (a revoked grant) does not stop the others.
 */
export async function syncGoogleHistory(now = new Date()) {
  const deadline = Date.now() + TIME_BUDGET_MS;
  const result = { synced: 0, failed: 0, deferred: 0 };
  for (const [source, list, sync] of [
    ["gsc", GoogleHistoryRepository.listGscProjects, syncGsc],
    ["ga4", GoogleHistoryRepository.listGa4Projects, syncGa4],
  ] as const) {
    for (const target of await list()) {
      // shortcut: projects past the budget wait for tomorrow in the same order; rotate the start if backfills often run over.
      if (Date.now() > deadline) {
        result.deferred += 1;
        continue;
      }
      try {
        await sync(target, now);
        result.synced += 1;
      } catch (error) {
        result.failed += 1;
        console.error(
          `[google-history] ${source} ${target.projectId} failed:`,
          error,
        );
      }
    }
  }
  return result;
}
