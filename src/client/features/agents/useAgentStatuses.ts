import { useQuery } from "@tanstack/react-query";
import { sort, sortBy } from "remeda";
import { getAgents, type Agent } from "@/client/design/agents/agentLinks";
import { usesBetterAuthClient } from "@/lib/auth-mode";
import { listAgentConnections } from "@/serverFunctions/mcp-connections";

export const AGENT_CONNECTIONS_QUERY_KEY = ["agentConnections"] as const;

type AgentConnections = Awaited<ReturnType<typeof listAgentConnections>>;

/**
 * Where one agent stands for the signed-in person. A live sign-in is
 * "connected" only when the agent made a successful call in the last
 * RECENT_USE_MS; otherwise it is "idle", since an agent removed on its own
 * side never tells us. With no live sign-in, the latest past one says whether
 * it expired, was disconnected or failed.
 */
export type AgentStatus = {
  agent: Agent;
  status: "connected" | "idle" | "expired" | "disconnected" | "failed" | "none";
  /** Expired: when it lapsed. Disconnected: when (null if not done here). Failed: when. */
  at: number | null;
  reason: string | null;
  lastUsedAt: string | null;
  /** What Disconnect clears. */
  grantIds: string[];
  recordIds: string[];
};

const RECENT_USE_MS = 7 * 24 * 60 * 60 * 1000;

/** A call in the last week: the only proof an agent still uses its sign-in. */
export function usedRecently(lastUsedAt: string | null) {
  return (
    lastUsedAt !== null && Date.now() - Date.parse(lastUsedAt) < RECENT_USE_MS
  );
}

const NEEDS_ATTENTION = new Set<AgentStatus["status"]>(["expired", "failed"]);

export function needsAttention(status: AgentStatus) {
  return NEEDS_ATTENTION.has(status.status);
}

export function useAgentStatuses(options?: {
  refetchInterval?: number | false;
}) {
  const query = useQuery({
    queryKey: AGENT_CONNECTIONS_QUERY_KEY,
    queryFn: () => listAgentConnections(),
    // Every App serves no MCP of its own: there is nothing to list.
    enabled: usesBetterAuthClient(),
    refetchInterval: options?.refetchInterval,
  });
  const agents = getAgents(`${window.location.origin}/mcp`);
  const statuses = query.data
    ? agentStatuses(agents, query.data)
    : agents.map((agent) => noStatus(agent));
  // Connected clients that aren't in the list, such as other MCP clients.
  const others = (query.data?.connections ?? []).filter(
    (connection) => !agents.some((agent) => agent.matches(connection)),
  );
  return { query, statuses, others, apiKeys: query.data?.apiKeys ?? [] };
}

function noStatus(agent: Agent): AgentStatus {
  return {
    agent,
    status: "none",
    at: null,
    reason: null,
    lastUsedAt: null,
    grantIds: [],
    recordIds: [],
  };
}

const RANK: Record<AgentStatus["status"], number> = {
  connected: 0,
  idle: 1,
  expired: 1,
  failed: 1,
  disconnected: 2,
  none: 3,
};

function agentStatuses(agents: Agent[], data: AgentConnections) {
  const statuses = agents.map((agent): AgentStatus => {
    const live = data.connections.filter(agent.matches);
    const ended = data.ended.filter(agent.matches);
    const recordIds = ended.map((record) => record.id);
    if (live.length > 0) {
      const lastUsed = sortBy(
        live
          .map((connection) => connection.lastUsedAt)
          .filter((value) => value !== null),
        (value) => value,
      ).at(-1);
      return {
        ...noStatus(agent),
        status: usedRecently(lastUsed ?? null) ? "connected" : "idle",
        lastUsedAt: lastUsed ?? null,
        grantIds: live.map((connection) => connection.id),
        recordIds,
      };
    }
    // Newest first from the server.
    const latest = ended[0];
    if (!latest) return noStatus(agent);
    return {
      ...noStatus(agent),
      status: latest.status,
      at: latest.at,
      reason: latest.reason,
      recordIds,
    };
  });
  // Connected first, then the ones that need attention, each in list order.
  return sort(
    statuses.map((status, index) => ({ status, index })),
    (a, b) =>
      RANK[a.status.status] - RANK[b.status.status] || a.index - b.index,
  ).map(({ status }) => status);
}
