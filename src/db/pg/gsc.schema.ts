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
import { organization } from "./better-auth-schema";
import { projects } from "./app.schema";

// See src/db/pg/app.schema.ts for why timestamps are ISO-8601 UTC text.
const isoNow = sql`to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

// Connected Google Search Console property per project.
// OAuth tokens live in the better-auth `account` table under providerId
// "google-search-console"; this row only records which verified property maps
// to a project and whose grant to use when calling the GSC API.
export const gscConnections = pgTable(
  "gsc_connections",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Stored verbatim from sites.list — "sc-domain:example.com",
    // "https://example.com/", or "sc-creator-profile:...". Never normalize;
    // GSC matches it byte-for-byte.
    siteUrl: text("site_url").notNull(),
    // Populated from sites.list `platformProperty` for social/video properties
    // (e.g. platform "youtube", handle "@channel"); null for website properties.
    platform: text("platform"),
    platformHandle: text("platform_handle"),
    // Whose google-search-console grant getAccessToken should use.
    connectedByUserId: text("connected_by_user_id").notNull(),
    gscAccountId: text("gsc_account_id"),
    connectedAccountEmail: text("connected_account_email"),
    // The last day the daily history sync kept (googleHistory.ts); null until
    // its first run, and again when the property changes.
    historySyncedThrough: text("history_synced_through"),
    createdAt: text("created_at").notNull().default(isoNow),
    updatedAt: text("updated_at").notNull().default(isoNow),
  },
  (table) => [
    // One selected property per project in v1; switching replaces the row.
    uniqueIndex("gsc_connections_project_idx").on(table.projectId),
    index("gsc_connections_organization_idx").on(table.organizationId),
  ],
);

// Search Console clicks per day, page and query, kept by the daily collector
// (googleHistory.ts) so history outlives Google's 16 months. Unlike the
// other history tables a day's row is updated in place: Google revises its
// last few days, and the final figure replaces the provisional one.
export const gscDaily = pgTable(
  "gsc_daily",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    page: text("page").notNull(),
    query: text("query").notNull(),
    clicks: integer("clicks").notNull(),
    impressions: integer("impressions").notNull(),
    ctr: doublePrecision("ctr").notNull(),
    position: doublePrecision("position").notNull(),
    capturedAt: text("captured_at").notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.projectId, table.date, table.page, table.query],
    }),
  ],
);

// Connected Bing Webmaster Tools site per project. Unlike Google, the Bing
// OAuth grant is stored on this row (encrypted like the `account` rows, see
// bingOAuth.ts): it is made for this project, read-only (webmaster.read).
// siteUrl is null between the consent and the site pick.
export const bingConnections = pgTable(
  "bing_connections",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Stored verbatim from GetUserSites; Bing matches it as given.
    siteUrl: text("site_url"),
    connectedByUserId: text("connected_by_user_id").notNull(),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    accessTokenExpiresAt: text("access_token_expires_at").notNull(),
    createdAt: text("created_at").notNull().default(isoNow),
    updatedAt: text("updated_at").notNull().default(isoNow),
  },
  (table) => [
    uniqueIndex("bing_connections_project_idx").on(table.projectId),
    index("bing_connections_organization_idx").on(table.organizationId),
  ],
);
