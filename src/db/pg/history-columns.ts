import { index, text, type PgColumn } from "drizzle-orm/pg-core";
import { projects } from "./app.schema";

// Columns every Postgres history table shares. SQLite: ../history-columns.ts.

export const projectId = () =>
  text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" });

export const capturedAt = () => text("captured_at").notNull();

/** Serves "this project's rows since a date", which every API read asks. */
export const byDate = (
  table: string,
  t: { projectId: PgColumn; capturedAt: PgColumn },
) => index(`${table}_project_captured_idx`).on(t.projectId, t.capturedAt);
