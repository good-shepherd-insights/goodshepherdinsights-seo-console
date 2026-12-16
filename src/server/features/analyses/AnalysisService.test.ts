import type { Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AnalysisService } from "@/server/features/analyses/AnalysisService";
import { migratedSqlite } from "@/server/features/history/sqliteTestDb";

// Against a real SQLite database built from the migrations, so the history
// reads run as production SQL.

vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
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

let client: Client;
beforeAll(async () => {
  const test = await migratedSqlite();
  client = test.client;
  testDb.holder.current = test.db;
});
afterAll(() => client.close());

describe("AnalysisService.run", () => {
  it("says no history is saved before the first sync", async () => {
    const result = await AnalysisService.run("proj_1", "traffic_drop");
    expect(result.status).toBe("no_history");
  });

  it("finds the page that lost clicks, and names the data behind each finding", async () => {
    // 56 days: /a sends 20 clicks a day, then 5 for the last 28; /b holds at 10.
    const rows = Array.from({ length: 56 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 9, 1 + i))
        .toISOString()
        .slice(0, 10);
      const a = i < 28 ? 20 : 5;
      return `('proj_1','${date}','https://x.test/a','roofs',${a},200,0.1,3,'x'),('proj_1','${date}','https://x.test/b','gutters',10,100,0.1,4,'x')`;
    });
    await client.execute(
      `INSERT INTO gsc_daily (project_id, date, page, query, clicks, impressions, ctr, position, captured_at) VALUES ${rows.join(",")}`,
    );
    const result = await AnalysisService.run("proj_1", "traffic_drop");
    if (result.status !== "ready") throw new Error(result.message);
    expect(result.tables[0].rows).toEqual([["/a", "560", "140", "420"]]);
    expect(
      result.findings.every((finding) =>
        finding.source.includes("Search Console history"),
      ),
    ).toBe(true);
  });
});
