import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agentWalletApprovalMessage } from "@/shared/agent-wallets";
import { AgentWalletService } from "./AgentWalletService";

const insert = vi.hoisted(() => vi.fn());

vi.mock("@/db", () => ({ withTenant: vi.fn() }));
vi.mock("@/server/features/projects/services/ProjectService", () => ({
  ProjectService: {},
}));
vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({
  AgentWalletRepository: { insert },
}));

const access = { userId: "user_1", organizationId: "org_1", role: "owner" };
const agent = privateKeyToAccount(generatePrivateKey());
const input = (signature: `0x${string}`) => ({
  name: "Hermes",
  address: agent.address,
  projectId: null,
  expiresAt: null,
  spendCapUsd: null,
  signature,
});

describe("createAgentWallet", () => {
  beforeEach(() => {
    insert.mockResolvedValue(undefined);
  });

  it("approves a wallet that signed the approval for this person", async () => {
    const signature = await agent.signMessage({
      message: agentWalletApprovalMessage("user_1"),
    });
    await AgentWalletService.createAgentWallet(access, input(signature));
    expect(insert.mock.calls[0]?.[0]).toMatchObject({
      userId: "user_1",
      address: agent.address.toLowerCase(),
    });
  });

  it("refuses a signature made for someone else, so nobody can claim another's wallet", async () => {
    const signature = await agent.signMessage({
      message: agentWalletApprovalMessage("user_2"),
    });
    await expect(
      AgentWalletService.createAgentWallet(access, input(signature)),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(insert).not.toHaveBeenCalled();
  });
});
