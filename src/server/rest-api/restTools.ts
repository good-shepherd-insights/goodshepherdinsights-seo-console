import { z } from "zod";
import { describeError, asAppError } from "@/server/lib/errors";
import { statusForAppError } from "@/server/lib/http-errors";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { authenticateApiKey, getApiKey } from "@/server/mcp/api-key-auth";
import { createMcpToolContext } from "@/server/mcp/context";
import { textOf } from "@/server/mcp/formatters";
import { isRecord } from "@/server/mcp/instrumentation";
import { registerOpenSeoTools } from "@/server/mcp/server";
import {
  callableTool,
  MAX_TOOL_INPUT_ELEMENTS,
} from "@/server/mcp/tool-definition";

// The REST API (/api/v1/{tool}): every OpenSEO tool, as the MCP server and
// the Every App gateway serve it, called with a JSON body and an API key. A
// tool added to registerOpenSeoTools is served here with no change.

type RestTool = ReturnType<typeof callableTool> & {
  name: string;
  title?: string;
  description?: string;
};

let registry: Map<string, RestTool> | undefined;

/** Every tool by name, built once per isolate. */
export function restTools() {
  if (!registry) {
    const tools = new Map<string, RestTool>();
    registerOpenSeoTools((tool) => {
      tools.set(tool.name, {
        ...callableTool(tool),
        name: tool.name,
        title: tool.config.title,
        description: tool.config.description,
      });
    });
    registry = tools;
  }
  return registry;
}

/** Counts object keys and array items, as the MCP SDK does, up to `max`. */
function overElementLimit(value: unknown, max: number) {
  let count = 0;
  const stack = [value];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isRecord(node)) continue;
    for (const child of Object.values(node)) {
      if (++count > max) return true;
      stack.push(child);
    }
  }
  return false;
}

/** The one error shape, also used by the API key refusals. */
function restError(status: number, error: string, description: string) {
  return Response.json({ error, error_description: description }, { status });
}

/** POST /api/v1/{tool}: runs the tool as the API key's user, in its org. */
export async function handleRestToolRequest(
  request: Request,
  toolName: string,
  env: unknown,
): Promise<Response> {
  // API keys exist only where Better Auth signs people in.
  if (!(await isHostedServerAuthMode())) {
    return restError(404, "not_found", "The REST API needs hosted mode.");
  }
  const apiKey = getApiKey(request);
  if (!apiKey) {
    return restError(401, "invalid_api_key", "Send an API key from Settings.");
  }

  try {
    const props = await authenticateApiKey(apiKey, request, env);
    if (props instanceof Response) return props;
    const tool = restTools().get(toolName);
    if (!tool) {
      return restError(404, "unknown_tool", `No tool named ${toolName}.`);
    }
    const body: unknown = await request.json().catch(() => undefined);
    if (!isRecord(body)) {
      return restError(400, "invalid_request", "Send a JSON object body.");
    }
    if (overElementLimit(body, MAX_TOOL_INPUT_ELEMENTS)) {
      return restError(
        413,
        "invalid_request",
        `The body has more than ${MAX_TOOL_INPUT_ELEMENTS} values.`,
      );
    }
    const args = tool.input.safeParse(body);
    if (!args.success) {
      return restError(400, "invalid_request", z.prettifyError(args.error));
    }
    const result = await tool.run(args.data, createMcpToolContext({}, props));
    if (result.isError) {
      return restError(422, "tool_error", textOf(result) || "The tool failed.");
    }
    return Response.json(
      isRecord(result.structuredContent)
        ? result.structuredContent
        : { text: textOf(result) },
    );
  } catch (error) {
    const appError = asAppError(error);
    if (appError) {
      return restError(
        statusForAppError(appError.code),
        appError.code.toLowerCase(),
        appError.message,
      );
    }
    console.error(`[rest-api] 500 (${toolName}): ${describeError(error)}`);
    return restError(500, "internal_error", "The request failed.");
  }
}
