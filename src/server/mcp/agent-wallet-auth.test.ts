import { decodePaymentRequiredHeader } from "@x402/core/http";
import {
  createSIWxPayload,
  encodeSIWxHeader,
  type CompleteSIWxInfo,
} from "@x402/extensions/sign-in-with-x";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateAgentWallet, signInChallenge } from "./agent-wallet-auth";

const mocks = vi.hoisted(() => ({
  getByAddress: vi.fn(),
  useNonce: vi.fn(),
  credentialProps: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getHostedBaseUrl: () => "https://app.test" }));
vi.mock("@/server/mcp/api-key-auth", () => ({
  credentialProps: mocks.credentialProps,
}));
vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({
  AgentWalletRepository: {
    getByAddress: mocks.getByAddress,
    useNonce: mocks.useNonce,
    setLastUsedAt: vi.fn(),
  },
}));

const account = privateKeyToAccount(generatePrivateKey());
const request = new Request("https://app.test/api/v1/get_thing", {
  method: "POST",
});

/** What an x402 client sends after reading our 402. */
async function signedProof() {
  const challenge = decodePaymentRequiredHeader(
    signInChallenge(request, {
      error: "x",
      error_description: "x",
    }).headers.get("PAYMENT-REQUIRED") ?? "",
  );
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- our own challenge, built by signInChallenge
  const extension = challenge.extensions?.["sign-in-with-x"] as {
    info: Omit<CompleteSIWxInfo, "chainId" | "type">;
  };
  const payload = await createSIWxPayload(
    { ...extension.info, chainId: "eip155:84532", type: "eip191" },
    account,
    request.url,
  );
  return encodeSIWxHeader(payload);
}

describe("authenticateAgentWallet", () => {
  beforeEach(() => {
    mocks.getByAddress.mockResolvedValue({
      id: "wallet_1",
      userId: "user_1",
      organizationId: "org_1",
      projectId: "project_1",
      expiresAt: null,
    });
    mocks.useNonce.mockResolvedValue(true);
    mocks.credentialProps.mockResolvedValue({ userId: "user_1" });
  });

  it("signs an approved wallet in as its person, scoped to its project", async () => {
    const result = await authenticateAgentWallet(
      await signedProof(),
      request,
      {},
    );
    expect(result).toEqual({ userId: "user_1" });
    expect(mocks.getByAddress).toHaveBeenCalledWith(account.address);
    expect(mocks.credentialProps.mock.calls[0]?.[0]).toEqual({
      userId: "user_1",
      organizationId: "org_1",
      projectId: "project_1",
      clientId: "agent_wallet",
      agentWalletId: "wallet_1",
    });
  });

  it("refuses a wallet nobody approved, without using up the nonce", async () => {
    mocks.getByAddress.mockResolvedValue(undefined);
    const result = await authenticateAgentWallet(
      await signedProof(),
      request,
      {},
    );
    expect(result instanceof Response && result.status).toBe(401);
    expect(mocks.useNonce).not.toHaveBeenCalled();
  });

  it("refuses a wallet whose approval has ended", async () => {
    mocks.getByAddress.mockResolvedValue({
      id: "wallet_1",
      expiresAt: "2020-01-01T00:00:00.000Z",
    });
    const result = await authenticateAgentWallet(
      await signedProof(),
      request,
      {},
    );
    expect(result instanceof Response && result.status).toBe(401);
    expect(mocks.credentialProps).not.toHaveBeenCalled();
  });

  it("refuses a signature that was already used", async () => {
    mocks.useNonce.mockResolvedValue(false);
    const result = await authenticateAgentWallet(
      await signedProof(),
      request,
      {},
    );
    expect(result instanceof Response && result.status).toBe(401);
    expect(mocks.credentialProps).not.toHaveBeenCalled();
  });
});
