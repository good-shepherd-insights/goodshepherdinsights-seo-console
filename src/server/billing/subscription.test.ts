import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTUMN_PAID_PLAN_FEATURE_ID,
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID,
} from "@/shared/billing";

interface CheckCallArg {
  featureId: string;
  requiredBalance?: number;
  sendEvent?: boolean;
  lock?: { lockId: string; enabled: true; expiresAt?: number };
}

interface FinalizeCallArg {
  lockId: string;
  action: "confirm" | "release";
  overrideValue?: number;
}

const { checkMock, finalizeMock, getOrCreateMock, kvGetMock, kvPutMock } =
  vi.hoisted(() => ({
    checkMock:
      vi.fn<(arg: CheckCallArg, options?: unknown) => Promise<unknown>>(),
    finalizeMock:
      vi.fn<
        (
          arg: FinalizeCallArg,
          options?: unknown,
        ) => Promise<{ success: boolean }>
      >(),
    getOrCreateMock: vi.fn(),
    kvGetMock: vi.fn(),
    kvPutMock: vi.fn(),
  }));

vi.mock("cloudflare:workers", () => ({
  env: { KV: { get: kvGetMock, put: kvPutMock } },
}));

vi.mock("@/server/billing/autumn", () => ({
  autumn: {
    check: checkMock,
    balances: { finalize: finalizeMock },
    customers: {
      getOrCreate: getOrCreateMock,
    },
  },
  AUTUMN_TRACK_RETRY_OPTIONS: {},
}));

// subscription.ts now imports posthog (for trackUsageCreditSpend); stub it so
// the test doesn't pull in the cloudflare:workers runtime it depends on.
vi.mock("@/server/lib/posthog", () => ({
  captureServerEvent: vi.fn(),
}));

vi.mock("@/server/email/onboarding-drip", () => ({
  sendCreditsExhaustedEvent: vi.fn(),
}));

import {
  customerHasPaidPlan,
  getOrCreateOrganizationCustomer,
  getUsageCreditsRemaining,
} from "./subscription";

describe("subscription billing", () => {
  beforeEach(() => {
    kvGetMock.mockResolvedValue(null);
    kvPutMock.mockResolvedValue(undefined);
    getOrCreateMock.mockResolvedValue({ id: "org_123" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("recovers from a degraded negative read when retryDenied is set", async () => {
    vi.useFakeTimers();
    checkMock
      .mockResolvedValueOnce({ allowed: false })
      .mockResolvedValueOnce({ allowed: true });

    const result = customerHasPaidPlan("org_123", { retryDenied: true });
    await vi.runAllTimersAsync();

    await expect(result).resolves.toBe(true);
    expect(checkMock).toHaveBeenCalledTimes(2);
    expect(checkMock).toHaveBeenCalledWith({
      customerId: "org_123",
      featureId: AUTUMN_PAID_PLAN_FEATURE_ID,
    });
  });

  it("treats an org with no Autumn customer as not on a paid plan", async () => {
    const notFound = { body: '{"code":"customer_not_found"}' };
    checkMock.mockRejectedValueOnce(Object.assign(new Error(), notFound));

    await expect(customerHasPaidPlan("org_123")).resolves.toBe(false);
  });

  it("retries a missing monthly balance once", async () => {
    vi.useFakeTimers();
    let monthlyChecks = 0;
    checkMock.mockImplementation(
      async ({ featureId }: { featureId: string }) => {
        if (featureId === AUTUMN_SEO_DATA_TOPUP_BALANCE_FEATURE_ID) {
          return { balance: null };
        }
        if (featureId === AUTUMN_SEO_DATA_BALANCE_FEATURE_ID) {
          monthlyChecks += 1;
          return monthlyChecks === 1
            ? { balance: null }
            : { balance: { remaining: 250 } };
        }
        throw new Error(`Unexpected feature ${featureId}`);
      },
    );

    const result = getUsageCreditsRemaining("org_123");
    await vi.runAllTimersAsync();

    await expect(result).resolves.toEqual({
      monthlyRemaining: 250,
      topupRemaining: 0,
      topupBudgetReached: false,
    });
    expect(monthlyChecks).toBe(2);
  });

  it("fails closed when the retry still has no monthly balance", async () => {
    vi.useFakeTimers();
    checkMock.mockResolvedValue({ balance: null });

    const result = getUsageCreditsRemaining("org_123");
    const assertion = expect(result).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    await vi.runAllTimersAsync();

    await assertion;
    expect(checkMock).toHaveBeenCalledTimes(3);
  });

  it("looks up the billing customer by organization id", async () => {
    getOrCreateMock.mockResolvedValue({ id: "cust_123" });

    await getOrCreateOrganizationCustomer({
      organizationId: "org_123",
      userId: "user_123",
      userEmail: "alice@example.com",
    });

    expect(getOrCreateMock).toHaveBeenCalledWith({
      customerId: "org_123",
      email: "alice@example.com",
    });
  });

  it("skips the Autumn round trip when the customer was recently ensured", async () => {
    kvGetMock.mockResolvedValue("1");

    const result = await getOrCreateOrganizationCustomer({
      organizationId: "org_123",
      userId: "user_123",
      userEmail: "alice@example.com",
    });

    expect(result).toEqual({ id: "org_123" });
    expect(getOrCreateMock).not.toHaveBeenCalled();
  });

  // A KV outage must never block billing; the customer still resolves.
  it.each([
    ["read", () => kvGetMock.mockRejectedValue(new Error("KV unavailable"))],
    ["write", () => kvPutMock.mockRejectedValue(new Error("KV unavailable"))],
  ])(
    "falls back to Autumn when the customer cache %s fails",
    async (_op, breakCache) => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      breakCache();
      getOrCreateMock.mockResolvedValue({ id: "cust_123" });

      await expect(
        getOrCreateOrganizationCustomer({
          organizationId: "org_123",
          userId: "user_123",
          userEmail: "alice@example.com",
        }),
      ).resolves.toEqual({ id: "cust_123" });
      expect(getOrCreateMock).toHaveBeenCalledWith({
        customerId: "org_123",
        email: "alice@example.com",
      });
    },
  );
});
