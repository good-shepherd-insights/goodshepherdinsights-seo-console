import type {
  CallToolResult,
  McpServer,
  StandardSchemaWithJSON,
  ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  createMcpToolContext,
  type McpProps,
  type ToolContext,
} from "@/server/mcp/context";
import {
  instrumentMcpToolHandler,
  instrumentMcpToolInput,
} from "@/server/mcp/instrumentation";
import { memoizeJsonSchema } from "@/server/mcp/json-schema-memo";
import { objectSchema } from "@/server/mcp/output-schemas";
import { rememberWidgetResult } from "@/server/mcp/widget-results";
import { MCP_WIDGET_TOOLS } from "@/shared/mcp-contracts";

// What an OpenSEO tool is, and the ways it is served: registered on an MCP
// server (registerOpenSeoTool) or called as a plain function (callableTool) by
// the Every App gateway and the REST API.

// Bounds schema validation work per call (GHSA-46jr-4wx8-v453), on every
// path. The largest real input is a 2,000-keyword list, far under this.
export const MAX_TOOL_INPUT_ELEMENTS = 20_000;

export type ToolSchema = z.ZodType | z.ZodRawShape;

// Tools declare inputSchema as either a raw Zod shape (most tools) or a full
// z.object (the GA4 tools); both normalize to one object schema at
// registration.
export type ToolArgs<Input extends ToolSchema> = Input extends z.ZodType
  ? z.infer<Input>
  : Input extends z.ZodRawShape
    ? z.infer<z.ZodObject<Input>>
    : never;

export type OpenSeoToolDefinition<Input extends ToolSchema> = {
  name: string;
  config: {
    title?: string;
    description?: string;
    inputSchema: Input;
    outputSchema?: ToolSchema;
    annotations?: ToolAnnotations;
    _meta?: Record<string, unknown>;
  };
  handler: (
    args: ToolArgs<Input>,
    context: ToolContext,
  ) => CallToolResult | Promise<CallToolResult>;
};

const widgetToolName = z.enum(MCP_WIDGET_TOOLS);

type ToolSchemas = {
  // Handed to the SDK, which converts them to JSON Schema for tools/list.
  inputSchema: StandardSchemaWithJSON;
  outputSchema: StandardSchemaWithJSON | undefined;
  // The same output schema as zod, for the handler instrumentation.
  outputZod: z.ZodType | undefined;
};

// Built once per isolate and shared by every per-request server (see
// transport.ts) so the SDK's JSON Schema conversion is paid once per tool, not
// once per request. The widget-source tools get a second entry for clients
// without MCP Apps support, which see an output schema without resultId.
const toolSchemaCache = new Map<string, ToolSchemas>();

function toolSchemas(
  tool: {
    name: string;
    config: { inputSchema: ToolSchema; outputSchema?: ToolSchema };
  },
  omitResultId: boolean,
): ToolSchemas {
  const key = omitResultId ? `${tool.name}/no-result-id` : tool.name;
  let schemas = toolSchemaCache.get(key);
  if (!schemas) {
    // Output objects must allow added fields, including nested objects. The
    // tools/list contract test checks every registered tool for cached-client
    // compatibility; input schemas keep their existing validation rules.
    const schema = objectSchema(tool.config.outputSchema);
    const outputZod =
      omitResultId && schema instanceof z.ZodObject
        ? schema.omit({ resultId: true })
        : schema;
    schemas = {
      inputSchema: memoizeJsonSchema(objectSchema(tool.config.inputSchema)),
      outputSchema: outputZod && memoizeJsonSchema(outputZod),
      outputZod,
    };
    toolSchemaCache.set(key, schemas);
  }
  return schemas;
}

export function registerOpenSeoTool<Input extends ToolSchema>(
  server: McpServer,
  tool: OpenSeoToolDefinition<Input>,
  authProps: McpProps,
  supportsApps: boolean,
) {
  const widgetSource = widgetToolName.safeParse(tool.name);
  const schemas = toolSchemas(tool, !supportsApps && widgetSource.success);
  const handler = instrumentMcpToolHandler(
    tool.name,
    schemas.outputZod,
    tool.handler,
  );
  server.registerTool(
    tool.name,
    {
      ...tool.config,
      // Wrapped per request, outside the isolate-wide cache: a rejection is
      // reported against this request's caller.
      inputSchema: instrumentMcpToolInput(
        tool.name,
        schemas.inputSchema,
        authProps,
      ),
      outputSchema: schemas.outputSchema,
    },
    async (args, context) => {
      const toolContext = createMcpToolContext(context, authProps);
      const result = await handler(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- args were validated against the tool's own inputSchema just above
        args as ToolArgs<Input>,
        toolContext,
      );
      if (!supportsApps || !widgetSource.success) return result;
      return rememberWidgetResult(
        widgetSource.data,
        args,
        result,
        toolContext.auth,
      );
    },
  );
}

/**
 * A tool as a function of arguments its caller has already validated against
 * `input`, for paths that are not an MCP server: the Every App gateway and the
 * REST API.
 */
export function callableTool<Input extends ToolSchema>(
  tool: OpenSeoToolDefinition<Input>,
) {
  const output = objectSchema(tool.config.outputSchema);
  const handler = instrumentMcpToolHandler(tool.name, output, tool.handler);
  return {
    input: objectSchema(tool.config.inputSchema),
    output,
    run: async (args: unknown, context: ToolContext) =>
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every caller validates args against `input` first
      handler(args as ToolArgs<Input>, context),
  };
}
