import { index, text, type SQLiteColumn } from "drizzle-orm/sqlite-core";
import { projects } from "./app.schema";

// Columns every SQLite history table shares (history.schema.ts,
// history-offsite.schema.ts). Postgres: ./pg/history-columns.ts.

export const projectId = () =>
  text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" });

export const capturedAt = () => text("captured_at").notNull();

/** Serves "this project's rows since a date", which every API read asks. */
export const byDate = (
  table: string,
  t: { projectId: SQLiteColumn; capturedAt: SQLiteColumn },
) => index(`${table}_project_captured_idx`).on(t.projectId, t.capturedAt);
