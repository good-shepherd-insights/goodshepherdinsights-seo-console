import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyPayment } from "./payments";

const used = vi.hoisted(() => new Set<string>());

vi.mock("cloudflare:workers", () => ({ env: { X402_PAY_TO: "0xpay" } }));
vi.mock("@/lib/auth", () => ({ getHostedBaseUrl: () => "https://app.test" }));
vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({
  AgentWalletRepository: {
    useNonce: async (key: string) => !used.has(key) && Boolean(used.add(key)),
  },
}));
// The facilitator accepts every payment, as it would before the first settle
// spends the Permit2 nonce on-chain.
vi.mock("@x402/core/server", () => ({
  HTTPFacilitatorClient: class {
    url = "";
  },
  x402ResourceServer: class {
    register() {
      return this;
    }
    initialize = async () => {};
    buildPaymentRequirements = async () => [{ scheme: "upto" }];
    verifyPayment = async () => ({ isValid: true });
  },
}));

const request = new Request("https://app.test/api/v1/get_thing");
const payment = {
  x402Version: 2,
  accepted: {},
  payload: {
    signature: "0xabc",
    permit2Authorization: {
      from: "0xPayer",
      permitted: { token: "0xusdc", amount: "2000000" },
      spender: "0xproxy",
      nonce: "42",
      deadline: String(Math.floor(Date.now() / 1000) + 300),
      witness: { to: "0xpay", facilitator: "0xf", validAfter: "0" },
    },
  },
};
const header = (json: string) => btoa(json);

describe("verifyPayment", () => {
  beforeEach(() => used.clear());

  it("runs one call per payment, however the header is re-encoded", async () => {
    const first = await verifyPayment(request, header(JSON.stringify(payment)));
    expect(first).not.toBeInstanceOf(Response);

    const reencoded = header(JSON.stringify(payment, null, 2));
    const second = await verifyPayment(request, reencoded);
    expect(second instanceof Response && second.status).toBe(402);
  });
});
