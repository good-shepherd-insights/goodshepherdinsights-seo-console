import { AgentConnectionRepository } from "@/server/mcp/repositories/AgentConnectionRepository";

// Writes to agent_connections from the OAuth flow and the MCP transport. The
// /ai agent list reads them back (connections.ts). Each one is best-effort:
// the list must never fail a sign-in, a token request or a tool call.

/**
 * Records one sign-in from the consent screen: approved (with its grant) or
 * not (with why).
 */
async function recordAgentSignIn(input: {
  userId: string;
  organizationId: string;
  clientId: string;
  clientName: string | undefined;
  redirectUri: string;
  grantId?: string;
  failureReason?: string;
}) {
  try {
    await AgentConnectionRepository.insert({
      id: crypto.randomUUID(),
      userId: input.userId,
      organizationId: input.organizationId,
      clientId: input.clientId,
      clientName: input.clientName ?? "MCP client",
      redirectUri: input.redirectUri,
      grantId: input.grantId ?? null,
      failureReason: input.failureReason ?? null,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("agent connections: recordAgentSignIn failed", error);
  }
}

/** The agent collected or refreshed its tokens: the grant now lapses then. */
async function recordAgentTokens(input: {
  userId: string;
  grantId: string;
  expiresAt: Date;
}) {
  try {
    await AgentConnectionRepository.setExpiresAt({
      userId: input.userId,
      grantId: input.grantId,
      expiresAt: input.expiresAt.toISOString(),
    });
  } catch (error) {
    console.error("agent connections: recordAgentTokens failed", error);
  }
}

// "Last used" needs minutes, not every call: one write per agent per isolate
// in this window keeps tool calls off the database.
const LAST_USED_WRITE_INTERVAL_MS = 10 * 60 * 1000;
const lastUsedWrites = new Map<string, number>();

async function recordAgentUse(auth: { userId: string; clientId: string }) {
  const key = `${auth.userId}:${auth.clientId}`;
  const now = Date.now();
  if (now - (lastUsedWrites.get(key) ?? 0) < LAST_USED_WRITE_INTERVAL_MS) {
    return;
  }
  lastUsedWrites.set(key, now);
  try {
    await AgentConnectionRepository.setLastUsedAt({
      userId: auth.userId,
      clientId: auth.clientId,
      lastUsedAt: new Date(now).toISOString(),
    });
  } catch (error) {
    lastUsedWrites.delete(key);
    console.error("agent connections: recordAgentUse failed", error);
  }
}

export const AgentSignIns = {
  recordAgentSignIn,
  recordAgentTokens,
  recordAgentUse,
};
