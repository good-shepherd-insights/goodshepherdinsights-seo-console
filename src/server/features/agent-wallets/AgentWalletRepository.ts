import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentWalletNonces, agentWallets } from "@/db/schema";

type NewAgentWallet = typeof agentWallets.$inferInsert;

async function insert(row: NewAgentWallet) {
  await db.insert(agentWallets).values(row);
}

// Settings reads and changes only the signed-in person's own rows.
async function listForUser(userId: string) {
  return db
    .select()
    .from(agentWallets)
    .where(eq(agentWallets.userId, userId))
    .orderBy(agentWallets.createdAt);
}

async function rename(userId: string, id: string, name: string) {
  await db
    .update(agentWallets)
    .set({ name })
    .where(and(eq(agentWallets.userId, userId), eq(agentWallets.id, id)));
}

async function remove(userId: string, id: string) {
  await db
    .delete(agentWallets)
    .where(and(eq(agentWallets.userId, userId), eq(agentWallets.id, id)));
}

/** The approval for a signer, at sign-in. */
async function getByAddress(address: string) {
  const [row] = await db
    .select()
    .from(agentWallets)
    .where(eq(agentWallets.address, address.toLowerCase()))
    .limit(1);
  return row ?? null;
}

async function getById(id: string) {
  const [row] = await db
    .select()
    .from(agentWallets)
    .where(eq(agentWallets.id, id))
    .limit(1);
  return row ?? null;
}

async function setLastUsedAt(id: string, lastUsedAt: string) {
  await db
    .update(agentWallets)
    .set({ lastUsedAt })
    .where(eq(agentWallets.id, id));
}

async function addSpent(id: string, usd: number) {
  await db
    .update(agentWallets)
    .set({ spentUsd: sql`${agentWallets.spentUsd} + ${usd}` })
    .where(eq(agentWallets.id, id));
}

/**
 * Marks a nonce used. False when it already was: a replayed signature. Old
 * nonces are cleared on the way, past the signatures' 5-minute lifetime.
 */
async function useNonce(nonce: string, now: Date) {
  const cutoff = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  await db
    .delete(agentWalletNonces)
    .where(lt(agentWalletNonces.usedAt, cutoff));
  const inserted = await db
    .insert(agentWalletNonces)
    .values({ nonce, usedAt: now.toISOString() })
    .onConflictDoNothing()
    .returning({ nonce: agentWalletNonces.nonce });
  return inserted.length === 1;
}

export const AgentWalletRepository = {
  insert,
  listForUser,
  rename,
  remove,
  getByAddress,
  getById,
  setLastUsedAt,
  addSpent,
  useNonce,
} as const;
