import { z } from "zod";
import { describeError, asAppError } from "@/server/lib/errors";
import { statusForAppError } from "@/server/lib/http-errors";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import {
  authenticateAgentWallet,
  getAgentWalletProof,
  signInChallenge,
} from "@/server/mcp/agent-wallet-auth";
import { authenticateApiKey, getApiKey } from "@/server/mcp/api-key-auth";
import { createMcpToolContext } from "@/server/mcp/context";
import { textOf } from "@/server/mcp/formatters";
import { X402_MAX_USD } from "@/server/x402/config";
import {
  isPayAsYouGoEnabled,
  paymentQuote,
  settlePayment,
  verifyPayment,
  type VerifiedPayment,
} from "@/server/x402/payments";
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
  const walletProof = apiKey ? null : getAgentWalletProof(request);
  if (!apiKey && !walletProof) {
    // 402, not 401: x402 clients read the sign-in challenge from it.
    return signInChallenge(request, {
      error: "invalid_api_key",
      error_description:
        "Send an API key from Settings, or sign in with an approved agent wallet.",
    });
  }

  let payment: VerifiedPayment | undefined;
  // null: the payment was made out but could not be charged.
  let paymentResponse: string | null | undefined;
  try {
    let props;
    if (apiKey) {
      props = await authenticateApiKey(apiKey, request, env);
    } else {
      props = await authenticateAgentWallet(walletProof!, request, env);
    }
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
    const context = createMcpToolContext({}, props);
    const paymentHeader = request.headers.get("PAYMENT-SIGNATURE");
    if (paymentHeader && isPayAsYouGoEnabled()) {
      const verified = await verifyPayment(request, paymentHeader);
      if (verified instanceof Response) return verified;
      payment = verified;
      context.auth.payer = { maxUsd: X402_MAX_USD, usedUsd: 0 };
    }
    let result;
    try {
      result = await tool.run(args.data, context);
    } finally {
      // Whatever the lookups cost is charged, even when the tool then failed.
      // A call that cost nothing settles nothing.
      if (payment && context.auth.payer && context.auth.payer.usedUsd > 0) {
        paymentResponse = await settlePayment(
          payment,
          context.auth.payer.usedUsd,
        );
      }
    }
    if (paymentResponse === null) {
      // shortcut: the lookups ran and were kept in history but went unpaid;
      // block the payer if this shows up in the settle-failure logs.
      return restError(
        402,
        "payment_failed",
        "The payment could not be charged. Nothing is returned.",
      );
    }
    const headers = paymentResponse
      ? { "PAYMENT-RESPONSE": paymentResponse }
      : undefined;
    if (result.isError) {
      return Response.json(
        {
          error: "tool_error",
          error_description: textOf(result) || "The tool failed.",
        },
        { status: 422, headers },
      );
    }
    return Response.json(
      isRecord(result.structuredContent)
        ? result.structuredContent
        : { text: textOf(result) },
      { headers },
    );
  } catch (error) {
    const appError = asAppError(error);
    // No plan or credits left: offer to run this call for a payment. Not on
    // a paid call, which would only ask again.
    if (
      !payment &&
      (appError?.code === "INSUFFICIENT_CREDITS" ||
        appError?.code === "PAYMENT_REQUIRED")
    ) {
      if (isPayAsYouGoEnabled()) {
        return paymentQuote(
          request,
          appError.code.toLowerCase(),
          appError.message,
        );
      }
    }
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
