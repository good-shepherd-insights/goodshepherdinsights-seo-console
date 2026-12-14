import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTUMN_SEO_DATA_BALANCE_FEATURE_ID } from "@/shared/billing";

const { checkMock } = vi.hoisted(() => ({
  checkMock: vi.fn<(arg: { featureId: string }) => Promise<unknown>>(),
}));

vi.mock("cloudflare:workers", () => ({
  env: { KV: { get: vi.fn(), put: vi.fn() } },
}));
vi.mock("@/server/billing/autumn", () => ({
  autumn: {
    check: checkMock,
    balances: { finalize: vi.fn() },
    customers: { getOrCreate: vi.fn() },
  },
  AUTUMN_TRACK_RETRY_OPTIONS: {},
}));
vi.mock("@/server/lib/posthog", () => ({ captureServerEvent: vi.fn() }));

import { getUsageCreditsRemaining } from "./subscription";

// The monthly auto-reload budget is Autumn's usage limit on the top-up
// balance: a check it refuses comes back with the balance still showing
// credits. What the metering seams make of that.
describe("auto-reload budget", () => {
  beforeEach(() => {
    // Monthly credits gone; $12 of top-up credits the budget holds back.
    checkMock.mockImplementation(async ({ featureId }) =>
      featureId === AUTUMN_SEO_DATA_BALANCE_FEATURE_ID
        ? { allowed: false, balance: { remaining: 0 } }
        : { allowed: false, balance: { remaining: 12000 } },
    );
  });

  it("reads a top-up balance that refuses with credits left as nothing to spend", async () => {
    await expect(getUsageCreditsRemaining("org_1")).resolves.toEqual({
      monthlyRemaining: 0,
      topupRemaining: 0,
      topupBudgetReached: true,
    });
  });
});
