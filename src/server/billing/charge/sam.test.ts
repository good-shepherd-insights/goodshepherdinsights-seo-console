import { beforeEach, describe, expect, it, vi } from "vitest";

const { trackTokens, check } = vi.hoisted(() => ({
  trackTokens: vi.fn<(args: object, options: object) => Promise<unknown>>(),
  check: vi.fn(),
}));
vi.mock("@/server/billing/autumn", () => ({ autumn: { trackTokens, check } }));

import { chargeSamStep, hasSamCredits } from "@/server/billing/charge/sam";

const step = {
  organizationId: "org_1",
  projectId: "proj_1",
  userId: "user_1",
  sessionId: "sess_1",
  usage: {
    id: "step_1",
    modelId: "anthropic/claude",
    inputTokens: 1000,
    outputTokens: 300,
    cachedInputTokens: 600,
    cacheCreationInputTokens: 100,
    reasoningTokens: 200,
  },
};

beforeEach(() => {
  trackTokens.mockResolvedValue({ balance: { remaining: 50 } });
});

describe("chargeSamStep", () => {
  it("charges each token pool once, idempotently, with the usage record", async () => {
    expect(await chargeSamStep(step)).toBe(true);
    expect(trackTokens.mock.calls[0]).toMatchObject([
      {
        customerId: "org_1",
        featureId: "sam_ai_credits",
        inputTokens: 300,
        cacheReadTokens: 600,
        cacheWriteTokens: 100,
        outputTokens: 100,
        reasoningTokens: 200,
        overageBehavior: "overflow",
        properties: {
          action: "samStep",
          label: "SAM",
          detail: "anthropic/claude",
          creditFeature: "agent",
          projectId: "proj_1",
        },
      },
      { headers: { "Idempotency-Key": "step_1" } },
    ]);
  });

  it("reports no credits left once a step spends the balance", async () => {
    trackTokens.mockResolvedValue({ balance: { remaining: -3 } });
    expect(await chargeSamStep(step)).toBe(false);
  });

  it("treats a step Autumn already charged as charged", async () => {
    trackTokens.mockRejectedValue(
      Object.assign(new Error("conflict"), { statusCode: 409 }),
    );
    expect(await chargeSamStep(step)).toBe(true);
  });
});

describe("hasSamCredits", () => {
  it("refuses Autumn's fail-open answer, which has no balance", async () => {
    check.mockResolvedValue({ allowed: true, balance: null });
    expect(await hasSamCredits("org_1")).toBe(false);
    check.mockResolvedValue({ allowed: true, balance: { remaining: 5 } });
    expect(await hasSamCredits("org_1")).toBe(true);
  });
});
