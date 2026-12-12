import { doublePrecision, index, pgTable, text } from "drizzle-orm/pg-core";
import { organization, user } from "./better-auth-schema";
import { projects } from "./app.schema";

// An agent's wallet address that a person approved in Settings, the keyless
// counterpart of an API key: the agent signs each request (Sign-In-With-X) and
// acts as that person in that organization. Deleting the row revokes it.
// Timestamps are ISO strings written by the app.
export const agentWallets = pgTable(
  "agent_wallets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Set when the agent may work on one project only.
    projectId: text("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    // Lowercase 0x address; one approval per address.
    address: text("address").notNull().unique(),
    // Most the agent may spend on paid lookups, in USD; null = no cap.
    spendCapUsd: doublePrecision("spend_cap_usd"),
    spentUsd: doublePrecision("spent_usd").notNull().default(0),
    expiresAt: text("expires_at"),
    lastUsedAt: text("last_used_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("agent_wallets_user_idx").on(table.userId)],
);

// Sign-In-With-X nonces already used, so a captured signature can't be
// replayed. Rows older than a signature's 5-minute lifetime can go.
export const agentWalletNonces = pgTable("agent_wallet_nonces", {
  nonce: text("nonce").primaryKey(),
  usedAt: text("used_at").notNull(),
});
