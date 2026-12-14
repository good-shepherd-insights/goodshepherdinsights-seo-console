import { eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { insertRows } from "@/db/runBatch";
import {
  ga4Connections,
  ga4Daily,
  gscConnections,
  gscDaily,
  projects,
} from "@/db/schema";

/** Live projects with a Search Console property, and how far their sync got. */
async function listGscProjects() {
  return db
    .select({
      projectId: gscConnections.projectId,
      syncedThrough: gscConnections.historySyncedThrough,
    })
    .from(gscConnections)
    .innerJoin(projects, eq(projects.id, gscConnections.projectId))
    .where(isNull(projects.archivedAt));
}

/** Live projects with an Analytics property, and how far their sync got. */
async function listGa4Projects() {
  return db
    .select({
      projectId: ga4Connections.projectId,
      syncedThrough: ga4Connections.historySyncedThrough,
    })
    .from(ga4Connections)
    .innerJoin(projects, eq(projects.id, ga4Connections.projectId))
    .where(isNull(projects.archivedAt));
}

// Kept apart from the data so a stretch with no rows (a new or quiet site)
// still moves the sync on.
async function markGscSynced(projectId: string, through: string) {
  await db
    .update(gscConnections)
    .set({ historySyncedThrough: through })
    .where(eq(gscConnections.projectId, projectId));
}

async function markGa4Synced(projectId: string, through: string) {
  await db
    .update(ga4Connections)
    .set({ historySyncedThrough: through })
    .where(eq(ga4Connections.projectId, projectId));
}

// Google revises its last few days, so a day pulled again replaces its
// numbers (the one exception to append-only history; see gsc.schema.ts).
async function keepGscRows(rows: (typeof gscDaily.$inferInsert)[]) {
  await insertRows(rows, (tx, chunk) =>
    tx
      .insert(gscDaily)
      .values(chunk)
      .onConflictDoUpdate({
        target: [
          gscDaily.projectId,
          gscDaily.date,
          gscDaily.page,
          gscDaily.query,
        ],
        set: {
          clicks: sql`excluded.clicks`,
          impressions: sql`excluded.impressions`,
          ctr: sql`excluded.ctr`,
          position: sql`excluded.position`,
          capturedAt: sql`excluded.captured_at`,
        },
      }),
  );
}

async function keepGa4Rows(rows: (typeof ga4Daily.$inferInsert)[]) {
  await insertRows(rows, (tx, chunk) =>
    tx
      .insert(ga4Daily)
      .values(chunk)
      .onConflictDoUpdate({
        target: [ga4Daily.projectId, ga4Daily.date, ga4Daily.landingPage],
        set: {
          sessions: sql`excluded.sessions`,
          activeUsers: sql`excluded.active_users`,
          engagedSessions: sql`excluded.engaged_sessions`,
          keyEvents: sql`excluded.key_events`,
          capturedAt: sql`excluded.captured_at`,
        },
      }),
  );
}

export const GoogleHistoryRepository = {
  listGscProjects,
  listGa4Projects,
  markGscSynced,
  markGa4Synced,
  keepGscRows,
  keepGa4Rows,
};
