import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bingConnections } from "@/db/schema";
import { connectorIsMember } from "@/server/features/google/connectorIsMember";

export type BingConnection = typeof bingConnections.$inferSelect;

/** The project's Bing grant, while the member who made it is still in the
 *  organization (see connectorIsMember). */
async function getByProjectId(
  projectId: string,
): Promise<BingConnection | null> {
  const rows = await db
    .select()
    .from(bingConnections)
    .where(
      and(
        eq(bingConnections.projectId, projectId),
        await connectorIsMember(bingConnections),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** A new consent replaces the project's grant; the site is picked again,
 *  since the Microsoft account may be a different one. */
async function saveGrant(input: {
  projectId: string;
  organizationId: string;
  connectedByUserId: string;
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresAt: string;
}): Promise<void> {
  await db
    .insert(bingConnections)
    .values({ id: crypto.randomUUID(), ...input })
    .onConflictDoUpdate({
      target: bingConnections.projectId,
      set: {
        ...input,
        siteUrl: null,
        updatedAt: sql`(current_timestamp)`,
      },
    });
}

async function updateTokens(
  id: string,
  tokens: {
    accessToken: string;
    accessTokenExpiresAt: string;
    refreshToken?: string;
  },
): Promise<void> {
  await db
    .update(bingConnections)
    .set({ ...tokens, updatedAt: sql`(current_timestamp)` })
    .where(eq(bingConnections.id, id));
}

async function setSite(projectId: string, siteUrl: string): Promise<void> {
  await db
    .update(bingConnections)
    .set({ siteUrl, updatedAt: sql`(current_timestamp)` })
    .where(eq(bingConnections.projectId, projectId));
}

async function deleteByProjectId(projectId: string): Promise<void> {
  await db
    .delete(bingConnections)
    .where(eq(bingConnections.projectId, projectId));
}

export const BingConnectionRepository = {
  getByProjectId,
  saveGrant,
  updateTokens,
  setSite,
  deleteByProjectId,
};
