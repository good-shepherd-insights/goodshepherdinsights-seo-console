import type { Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { syncGoogleHistory } from "./googleHistory";
import { migratedSqlite } from "@/server/features/history/sqliteTestDb";

// The daily Google sync against the real migrated schema, with Google's APIs
// stubbed: a quiet stretch must still move the backfill on.

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));

// runBatch and the repositories reach the test database through these.
const testDb = vi.hoisted(() => {
  const holder = { current: {} };
  const proxy = new Proxy(
    {},
    { get: (_, key): unknown => Reflect.get(holder.current, key) },
  );
  return { holder, proxy };
});
vi.mock("@/db/d1/client", () => ({ d1Db: testDb.proxy }));
vi.mock("@/db", () => ({ db: testDb.proxy }));

const google = vi.hoisted(() => ({
  getPerformance: vi.fn(),
  runReport: vi.fn(),
}));
vi.mock("@/server/features/gsc/services/GscService", () => ({
  GscService: { getPerformance: google.getPerformance },
}));
vi.mock("@/server/features/gsc/searchAnalytics", () => ({
  GSC_API_MAX_ROW_LIMIT: 25000,
}));
vi.mock("@/server/features/ga4/services/Ga4ReportingService", () => ({
  Ga4ReportingService: { runReport: google.runReport },
}));

let client: Client;

beforeAll(async () => {
  const test = await migratedSqlite();
  client = test.client;
  testDb.holder.current = test.db;
  await client.execute(
    `INSERT INTO gsc_connections (id, project_id, organization_id, site_url, connected_by_user_id)
     VALUES ('c1', 'proj_1', 'org_1', 'sc-domain:a.com', 'user_1')`,
  );
});

afterAll(() => client.close());

const syncedThrough = async () =>
  (
    await client.execute(
      "SELECT history_synced_through AS d FROM gsc_connections",
    )
  ).rows[0]?.d;

const gscRow = (clicks: number) => ({
  keys: ["2026-12-10", "https://a.com/", "roofer"],
  clicks,
  impressions: 50,
  ctr: clicks / 50,
  position: 4,
});

describe("syncGoogleHistory", () => {
  it("moves a backfill on through days with no data", async () => {
    google.getPerformance.mockResolvedValue({ rows: [] });
    // The first sync starts at the backfill and takes at most 90 days.
    await syncGoogleHistory(new Date("2026-12-12T09:00:00Z"));
    expect(google.getPerformance).toHaveBeenLastCalledWith(
      expect.objectContaining({
        startDate: "2025-08-12",
        endDate: "2025-11-09",
      }),
    );
    expect(await syncedThrough()).toBe("2025-11-09");
    // The next goes on from there, less the days Google revises.
    await syncGoogleHistory(new Date("2026-12-13T09:00:00Z"));
    expect(google.getPerformance).toHaveBeenLastCalledWith(
      expect.objectContaining({ startDate: "2025-11-06" }),
    );
    expect(await syncedThrough()).toBe("2026-02-03");
  });

  it("keeps a day's rows once, updated when Google revises them", async () => {
    google.getPerformance.mockResolvedValueOnce({ rows: [gscRow(3)] });
    await syncGoogleHistory(new Date("2026-12-14T09:00:00Z"));
    google.getPerformance.mockResolvedValueOnce({ rows: [gscRow(5)] });
    await syncGoogleHistory(new Date("2026-12-15T09:00:00Z"));
    const rows = await client.execute("SELECT clicks FROM gsc_daily");
    expect(rows.rows.map((r) => r.clicks)).toEqual([5]);
  });
});
