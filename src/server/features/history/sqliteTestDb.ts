import { readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

/**
 * For tests: an in-memory SQLite database built from every migration in
 * drizzle/sqlite, so writers run against the production DDL. Mock
 * "@/db/d1/client" (runBatch) and "@/db" with the returned db.
 */
export async function migratedSqlite() {
  const client = createClient({ url: "file::memory:" });
  const tags = readFileSync("drizzle/sqlite/meta/_journal.json", "utf8")
    .match(/"tag": "[^"]+"/g)
    ?.map((entry) => entry.slice(8, -1));
  for (const tag of tags ?? []) {
    await client.executeMultiple(
      readFileSync(`drizzle/sqlite/${tag}.sql`, "utf8").replaceAll(
        "--> statement-breakpoint",
        "",
      ),
    );
  }
  await client.executeMultiple(
    `INSERT INTO organization (id, name, slug, created_at) VALUES ('org_1', 'Org', 'org', 0);
     INSERT INTO projects (id, organization_id, name) VALUES ('proj_1', 'org_1', 'Site');`,
  );
  return { client, db: drizzle(client) };
}
