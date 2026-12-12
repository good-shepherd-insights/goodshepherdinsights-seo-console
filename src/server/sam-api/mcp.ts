import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { getHostedBaseUrl } from "@/lib/auth";
import { MCP_SCOPE } from "@/lib/oauth-resource";
import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import {
  createMcpToolContext,
  createWorkersOAuthMcpProps,
} from "@/server/mcp/context";
import {
  instrumentMcpToolHandler,
  PUBLIC_LOOKUPS,
} from "@/server/mcp/instrumentation";
import { registerOpenSeoTools } from "@/server/mcp/server";
import {
  MAX_TOOL_INPUT_ELEMENTS,
  type OpenSeoToolDefinition,
  type ToolArgs,
  type ToolSchema,
} from "@/server/mcp/tool-definition";
import { verifySamPass } from "@/server/sam-api/pass";

// SAM asks the user once per run before calls not traced as free (FREE_TOOLS in SAM).

export async function handleSamMcpRequest(request: Request): Promise<Response> {
  if (!(await isHostedServerAuthMode())) {
    return new Response("Not Found", { status: 404 });
  }
  const pass = await verifySamPass(request);
  if (!pass) return new Response("Unauthorized", { status: 401 });

  // A pass can outlive the membership, so both are read on every request.
  const [membership, user] = await Promise.all([
    AuthRepository.getMembership(pass.sub, pass.organizationId),
    AuthRepository.getHostedUser(pass.sub),
  ]);
  if (!membership || !user?.email) {
    return new Response("Unauthorized", { status: 401 });
  }

  const props = createWorkersOAuthMcpProps({
    userId: pass.sub,
    userEmail: user.email,
    organizationId: pass.organizationId,
    role: membership.role,
    baseUrl: getHostedBaseUrl(),
    // First-party: not an external MCP client (see isHostedMcpClient).
    clientId: null,
    scopes: [MCP_SCOPE],
    // Every call is held to the chat's project (instrumentMcpToolHandler).
    projectId: pass.projectId,
  });

  const server = new McpServer(
    { name: "sam-tools", version: "1.0.0" },
    { maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS },
  );
  const register = <Input extends ToolSchema>(
    tool: OpenSeoToolDefinition<Input>,
  ) => {
    const { inputSchema: input, title, description, annotations } = tool.config;
    // Tools declare a raw shape or a full z.object (the GA4 tools). Only tools
    // scoped to one project, held to it by the handler wrapper, plus the
    // public lookups.
    if (input instanceof z.ZodType && !(input instanceof z.ZodObject)) return;
    const schema: z.ZodObject =
      input instanceof z.ZodObject ? input : z.object(input);
    const publicLookup = PUBLIC_LOOKUPS.has(tool.name);
    if (!publicLookup && !("projectId" in schema.shape)) return;
    const handler = instrumentMcpToolHandler(
      tool.name,
      undefined,
      tool.handler,
    );
    server.registerTool(
      tool.name,
      {
        title,
        description,
        annotations,
        inputSchema: schema,
      },
      async (args, context) =>
        handler(
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- validated against the tool's own inputSchema just above
          args as ToolArgs<Input>,
          createMcpToolContext(context, props),
        ),
    );
  };
  registerOpenSeoTools(register);

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await Promise.all([
      transport.close().catch(() => {}),
      server.close().catch(() => {}),
    ]);
  }
}
