import { beforeEach, expect, it, vi } from "vitest";
import { McpConnectionsService } from "./connections";

const helpers = vi.hoisted(() => ({
  listUserGrants: vi.fn(),
  lookupClient: vi.fn(),
  revokeGrant: vi.fn(),
}));

const listClaimedGuestUserIds = vi.hoisted(() => vi.fn());
const records = vi.hoisted(() => ({
  listForUsers: vi.fn(),
  markRevoked: vi.fn(),
  listApiKeys: vi.fn(),
}));

vi.mock("@/server/mcp/oauth-provider", () => ({
  getCapturedOAuthHelpers: () => helpers,
}));
vi.mock("@/server/auth/repositories/GuestAccountRepository", () => ({
  GuestAccountRepository: { listClaimedGuestUserIds },
}));
vi.mock("@/server/mcp/repositories/AgentConnectionRepository", () => ({
  AgentConnectionRepository: records,
}));

beforeEach(() => {
  listClaimedGuestUserIds.mockResolvedValue([]);
  records.listForUsers.mockResolvedValue([]);
  records.listApiKeys.mockResolvedValue([]);
});

it("lists grants newest first with the client name, chat app and bound organization", async () => {
  helpers.listUserGrants.mockResolvedValue({
    items: [
      {
        id: "grant-old",
        clientId: "claude",
        metadata: { organizationId: "org-1" },
        createdAt: 1_700_000_000,
      },
      {
        id: "grant-new",
        clientId: "deleted-client",
        metadata: null,
        createdAt: 1_700_000_100,
      },
    ],
  });
  helpers.lookupClient.mockImplementation((clientId: string) =>
    Promise.resolve(
      clientId === "claude"
        ? {
            clientName: "Claude",
            redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
          }
        : null,
    ),
  );

  await expect(
    McpConnectionsService.listMcpConnections("user-1"),
  ).resolves.toEqual([
    {
      id: "grant-new",
      clientName: "MCP client",
      webChat: null,
      webApp: null,
      createdAt: 1_700_000_100_000,
      lastUsedAt: null,
      organizationId: null,
    },
    {
      id: "grant-old",
      clientName: "Claude",
      webChat: "claude",
      webApp: "claude",
      createdAt: 1_700_000_000_000,
      lastUsedAt: null,
      organizationId: "org-1",
    },
  ]);
});

it("lists and revokes the agent connections of guests the user claimed", async () => {
  listClaimedGuestUserIds.mockResolvedValue(["guest-1"]);
  helpers.listUserGrants.mockImplementation((ownerId: string) =>
    Promise.resolve({
      items:
        ownerId === "guest-1"
          ? [{ id: "grant-guest", clientId: "chatgpt", createdAt: 1 }]
          : [],
    }),
  );
  helpers.lookupClient.mockResolvedValue(null);

  await expect(
    McpConnectionsService.listMcpConnections("user-1"),
  ).resolves.toMatchObject([{ id: "grant-guest" }]);

  await McpConnectionsService.revokeMcpConnection("user-1", {
    grantId: "grant-guest",
  });
  expect(helpers.revokeGrant).toHaveBeenCalledWith("grant-guest", "guest-1");
});
