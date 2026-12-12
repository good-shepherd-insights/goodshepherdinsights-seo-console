import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import {
  createWorkersOAuthMcpProps,
  type ToolContext,
} from "@/server/mcp/context";
import { handleRestToolRequest } from "./restTools";

const mocks = vi.hoisted(() => ({
  authenticateApiKey: vi.fn(),
  handler: vi.fn<(args: unknown, context: ToolContext) => Promise<unknown>>(),
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => true,
}));
vi.mock("@/lib/auth", () => ({ getHostedBaseUrl: () => "https://app.test" }));
vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({}));
vi.mock("@/server/mcp/api-key-auth", () => ({
  getApiKey: (request: Request) =>
    request.headers.get("Authorization")?.replace("Bearer ", "") ?? null,
  authenticateApiKey: mocks.authenticateApiKey,
}));
vi.mock("@/server/mcp/instrumentation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  instrumentMcpToolHandler: (_name: string, _output: unknown, run: unknown) =>
    run,
}));
vi.mock("@/server/mcp/server", () => ({
  registerOpenSeoTools: (register: (tool: unknown) => void) =>
    register({
      name: "get_thing",
      config: { inputSchema: { projectId: z.string() } },
      handler: mocks.handler,
    }),
}));

const call = (tool: string, body: unknown, key = "oseo_key") =>
  handleRestToolRequest(
    new Request(`https://app.test/api/v1/${tool}`, {
      method: "POST",
      headers: key ? { Authorization: `Bearer ${key}` } : {},
      body: JSON.stringify(body),
    }),
    tool,
    {},
  );

describe("handleRestToolRequest", () => {
  beforeEach(() => {
    mocks.authenticateApiKey.mockResolvedValue(
      createWorkersOAuthMcpProps({
        userId: "user_1",
        userEmail: "user@example.com",
        organizationId: "org_1",
        role: "owner",
        baseUrl: "https://app.test",
        clientId: "api_key",
        scopes: [],
      }),
    );
    mocks.handler.mockResolvedValue({
      content: [{ type: "text", text: "ok" }],
      structuredContent: { rows: [1] },
    });
  });

  it("answers a call without a credential with a wallet sign-in challenge", async () => {
    const response = await call("get_thing", { projectId: "p" }, "");
    expect(response.status).toBe(402);
    const challenge = decodePaymentRequiredHeader(
      response.headers.get("PAYMENT-REQUIRED") ?? "",
    );
    expect(challenge.extensions?.["sign-in-with-x"]).toMatchObject({
      info: { domain: "app.test", uri: "https://app.test/api/v1/get_thing" },
      supportedChains: [{ chainId: "eip155:84532", type: "eip191" }],
    });
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("runs the tool as the key's organization and returns its structured result", async () => {
    const response = await call("get_thing", { projectId: "p" });
    expect(await response.json()).toEqual({ rows: [1] });
    const [args, context] = mocks.handler.mock.calls[0] ?? [];
    expect(args).toEqual({ projectId: "p" });
    expect(context?.auth.organizationId).toBe("org_1");
  });

  it("rejects input the tool's schema refuses", async () => {
    const response = await call("get_thing", { projectId: 4 });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_request" });
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("answers an unknown tool with 404", async () => {
    const response = await call("no_such_tool", {});
    expect(response.status).toBe(404);
  });

  it("maps an app error to its HTTP status", async () => {
    mocks.handler.mockRejectedValue(new AppError("INSUFFICIENT_CREDITS"));
    const response = await call("get_thing", { projectId: "p" });
    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({
      error: "insufficient_credits",
    });
  });

  it("refuses a body over the agent path's element limit", async () => {
    const response = await call("get_thing", {
      projectId: "p",
      keywords: Array.from({ length: 20_001 }, () => "k"),
    });
    expect(response.status).toBe(413);
    expect(mocks.handler).not.toHaveBeenCalled();
  });
});
