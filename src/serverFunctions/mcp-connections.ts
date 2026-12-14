import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  disconnectAgentSchema,
  McpConnectionsService,
  revokeMcpConnectionSchema,
} from "@/server/mcp/connections";
import { getConsentRequest } from "@/server/mcp/oauth-provider";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";

export const getMcpConsentRequest = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .validator(z.object({ query: z.string() }))
  .handler(({ data }) => getConsentRequest(getRequest(), data.query));

export const listMcpConnections = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(({ context }) =>
    McpConnectionsService.listMcpConnections(context.userId),
  );

// The agent list on /ai: live grants, plus sign-ins that expired or failed.
export const listAgentConnections = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(({ context }) =>
    McpConnectionsService.listAgentConnections(context.userId),
  );

export const revokeMcpConnection = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(revokeMcpConnectionSchema)
  .handler(({ data, context }) =>
    McpConnectionsService.revokeMcpConnection(context.userId, data),
  );

export const disconnectAgent = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(disconnectAgentSchema)
  .handler(({ data, context }) =>
    McpConnectionsService.disconnectAgent(context.userId, data),
  );
