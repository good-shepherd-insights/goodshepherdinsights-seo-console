import { sql } from "drizzle-orm";
import {
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { projects } from "./app.schema";
import { organization } from "./better-auth-schema";

const isoNow = sql`to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

// Keep this definition structurally identical to ../ga4.schema.ts.
export const ga4Connections = pgTable(
  "ga4_connections",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    propertyId: text("property_id").notNull(),
    propertyDisplayName: text("property_display_name").notNull(),
    propertyTimeZone: text("property_time_zone").notNull(),
    propertyCurrencyCode: text("property_currency_code").notNull(),
    connectedByUserId: text("connected_by_user_id").notNull(),
    ga4AccountId: text("ga4_account_id").notNull(),
    connectedAccountEmail: text("connected_account_email"),
    // The last day the daily history sync kept (googleHistory.ts); null until
    // its first run, and again when the property changes.
    historySyncedThrough: text("history_synced_through"),
    createdAt: text("created_at").notNull().default(isoNow),
    updatedAt: text("updated_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("ga4_connections_project_idx").on(table.projectId),
    index("ga4_connections_organization_idx").on(table.organizationId),
    index("ga4_connections_connector_idx").on(
      table.connectedByUserId,
      table.ga4AccountId,
    ),
  ],
);

// Organic Google Analytics traffic per day and landing page, kept by the
// daily collector (googleHistory.ts). Like gsc_daily, a revised day is
// updated in place.
export const ga4Daily = pgTable(
  "ga4_daily",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    landingPage: text("landing_page").notNull(),
    sessions: integer("sessions").notNull(),
    activeUsers: integer("active_users").notNull(),
    engagedSessions: integer("engaged_sessions").notNull(),
    keyEvents: doublePrecision("key_events").notNull(),
    capturedAt: text("captured_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.projectId, table.date, table.landingPage] }),
  ],
);
