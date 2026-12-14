import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  creditsForProviderUsd,
} from "@/shared/billing";
import type { PaidAction } from "@/shared/prices";

type Pool = "monthly" | "topup";

const { autumn, balances, agentWallets, isHosted } = vi.hoisted(() => {
  const pools = { monthly: 0, topup: 0, budgetSpent: false };
  const locks = new Map<string, { pool: Pool; credits: number }>();
  return {
    balances: pools,
    isHosted: vi.fn(),
    agentWallets: { getById: vi.fn(), addSpent: vi.fn() },
    // Autumn's lock is atomic: a hold the balance can't cover is refused.
    autumn: {
      check: vi.fn(
        async (args: {
          featureId: string;
          requiredBalance: number;
          lock: { lockId: string };
        }): Promise<{
          allowed: boolean;
          balance: { remaining: number } | null;
        }> => {
          const pool: Pool =
            args.featureId === "usage_credits" ? "monthly" : "topup";
          // A spent auto-reload budget refuses top-up with credits left.
          if (
            pools[pool] < args.requiredBalance ||
            (pool === "topup" && pools.budgetSpent)
          )
            return { allowed: false, balance: { remaining: pools[pool] } };
          pools[pool] -= args.requiredBalance;
          locks.set(args.lock.lockId, { pool, credits: args.requiredBalance });
          return { allowed: true, balance: { remaining: pools[pool] } };
        },
      ),
      balances: {
        finalize: vi.fn(
          async (args: {
            lockId: string;
            action: "confirm" | "release";
            overrideValue?: number;
          }) => {
            const lock = locks.get(args.lockId);
            if (!lock) throw new Error("Lock not found");
            locks.delete(args.lockId);
            pools[lock.pool] += lock.credits - (args.overrideValue ?? 0);
            return { success: true };
          },
        ),
      },
    },
  };
});

vi.mock("cloudflare:workers", () => ({
  // The Autumn customer is known to exist.
  env: { KV: { get: async () => "1" } },
  waitUntil: () => {
    throw new Error("no request");
  },
}));
vi.mock("@/server/billing/autumn", () => ({
  autumn,
  AUTUMN_TRACK_RETRY_OPTIONS: {},
}));
vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({
  AgentWalletRepository: agentWallets,
}));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: isHosted,
}));
vi.mock("@/server/lib/posthog", () => ({ captureServerEvent: vi.fn() }));
vi.mock("@/server/email/onboarding-drip", () => ({
  sendCreditsExhaustedEvent: vi.fn(),
}));

import { sendCreditsExhaustedEvent } from "@/server/email/onboarding-drip";
import { charge, reserve, settle } from "@/server/billing/charge";
import { DataforseoChargedTaskError } from "@/server/lib/dataforseo/envelope";

const customer = {
  organizationId: "org_1",
  userId: "user_1",
  userEmail: "a@example.com",
};

// A feature's new paid action: its price entry is all it adds to the table.
const lookup: PaidAction<{ rows: number }> = {
  id: "sampleLookup",
  label: "Sample lookup",
  creditFeature: "keyword_research",
  credits: (input) => input.rows * 10,
};
const input = { rows: 3 }; // a 30-credit quote

const ok = vi.fn();

beforeEach(() => {
  balances.monthly = 1000;
  balances.topup = 0;
  balances.budgetSpent = false;
  isHosted.mockResolvedValue(true);
  agentWallets.getById.mockResolvedValue(null);
  ok.mockResolvedValue({ data: "result" });
});

describe("charge", () => {
  it("runs a new action from its price entry and one call, charging the quote", async () => {
    expect(await charge(customer, lookup, input, ok)).toBe("result");
    expect(balances.monthly).toBe(970);
  });

  it("writes the usage record on the hold and the settle", async () => {
    await charge(customer, lookup, input, ok, { detail: "example.com" });
    const record = {
      action: "sampleLookup",
      label: "Sample lookup",
      detail: "example.com",
      creditFeature: "keyword_research",
    };
    expect(autumn.check.mock.calls[0][0]).toMatchObject({
      properties: record,
    });
    expect(autumn.balances.finalize.mock.calls[0][0]).toMatchObject({
      properties: record,
    });
  });

  it("settles at the provider's cost when it is under the quote", async () => {
    ok.mockResolvedValue({ data: "result", billing: { costUsd: 0.002 } });
    await charge(customer, lookup, input, ok);
    expect(balances.monthly).toBe(1000 - creditsForProviderUsd(0.002));
  });

  it("charges an actual above the quote at the quote, and logs it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    ok.mockResolvedValue({ data: "result", billing: { costUsd: 1 } });
    await charge(customer, lookup, input, ok);
    expect(balances.monthly).toBe(970);
    expect(error).toHaveBeenCalledWith(
      "[billing] estimate undershoot",
      expect.objectContaining({ quoted: 30 }),
    );
  });

  it("releases the hold when the work fails", async () => {
    ok.mockRejectedValue(new Error("provider down"));
    await expect(charge(customer, lookup, input, ok)).rejects.toThrow(
      "provider down",
    );
    expect(balances.monthly).toBe(1000);
  });

  it("does not charge a failure the provider billed, and logs the cost", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    ok.mockRejectedValue(
      new DataforseoChargedTaskError("task failed", {
        costUsd: 0.01,
        path: ["v3", "x"],
      }),
    );
    await expect(charge(customer, lookup, input, ok)).rejects.toThrow(
      "task failed",
    );
    expect(balances.monthly).toBe(1000);
    expect(warn).toHaveBeenCalledWith(
      "[billing] provider cost absorbed",
      expect.objectContaining({ costUsd: 0.01 }),
    );
  });

  it("lets only one of two racing charges through when the balance covers one", async () => {
    balances.monthly = 30;
    const results = await Promise.allSettled([
      charge(customer, lookup, input, ok),
      charge(customer, lookup, input, ok),
    ]);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toMatchObject([{ reason: { code: "INSUFFICIENT_CREDITS" } }]);
    expect(ok).toHaveBeenCalledOnce();
    expect(balances.monthly).toBe(0);
  });

  it("splits a quote monthly first, then top-up, and settles monthly first", async () => {
    balances.monthly = 10;
    balances.topup = 100;
    ok.mockResolvedValue({ data: "result", billing: { credits: 15 } });
    await charge(customer, lookup, input, ok);
    expect(balances).toMatchObject({ monthly: 0, topup: 95 });
  });

  it("refuses with INSUFFICIENT_CREDITS, before the work, when no pool covers the quote", async () => {
    balances.monthly = 10;
    balances.topup = 10;
    await expect(charge(customer, lookup, input, ok)).rejects.toMatchObject({
      code: "INSUFFICIENT_CREDITS",
    });
    expect(ok).not.toHaveBeenCalled();
  });

  it("refuses an agent wallet's charge past its cap before the work", async () => {
    agentWallets.getById.mockResolvedValue({ spendCapUsd: 1, spentUsd: 0.98 });
    await expect(
      charge({ ...customer, agentWalletId: "wallet_1" }, lookup, input, ok),
    ).rejects.toMatchObject({ code: "PLAN_LIMIT_REACHED" });
    expect(ok).not.toHaveBeenCalled();
  });

  it("counts a held quote against the agent wallet cap until it settles", async () => {
    let spentUsd = 0;
    agentWallets.getById.mockImplementation(async () => ({
      spendCapUsd: 0.05,
      spentUsd,
    }));
    agentWallets.addSpent.mockImplementation(
      async (_id: string, usd: number) => {
        spentUsd += usd;
      },
    );
    const agent = { ...customer, agentWalletId: "wallet_1" };

    const first = await reserve(agent, lookup, input);
    await expect(reserve(agent, lookup, input)).rejects.toMatchObject({
      code: "PLAN_LIMIT_REACHED",
    });
    await settle(agent, first, { credits: 10 });
    expect(spentUsd).toBeCloseTo(0.01);
  });

  it("names a spent auto-reload budget, without the credits-exhausted email", async () => {
    balances.monthly = 0;
    balances.topup = 12_000;
    balances.budgetSpent = true;
    await expect(charge(customer, lookup, input, ok)).rejects.toThrow(/budget/);
    expect(sendCreditsExhaustedEvent).not.toHaveBeenCalled();
  });

  it("retries a fail-open hold once on the same lock, then fails closed", async () => {
    autumn.check
      .mockResolvedValueOnce({ allowed: true, balance: null })
      .mockResolvedValueOnce({ allowed: true, balance: null });
    await expect(charge(customer, lookup, input, ok)).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
    });
    const [first, second] = autumn.check.mock.calls.map(
      ([args]) => args.lock.lockId,
    );
    expect(first).toBe(second);
    expect(ok).not.toHaveBeenCalled();
  });

  it("reads a retried hold's lock_already_exists as held", async () => {
    autumn.check
      .mockResolvedValueOnce({ allowed: true, balance: null })
      .mockRejectedValueOnce(
        Object.assign(new Error("409"), { body: "lock_already_exists" }),
      );
    expect(await charge(customer, lookup, input, ok)).toBe("result");
  });

  it("reads a retried finalize's Lock not found as settled", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    autumn.balances.finalize
      .mockRejectedValueOnce(Object.assign(new Error("503"), { body: "" }))
      .mockRejectedValueOnce(
        Object.assign(new Error("400"), { body: "Lock not found" }),
      );
    await charge(customer, lookup, input, ok);
    expect(autumn.balances.finalize).toHaveBeenCalledTimes(2);
    expect(error).not.toHaveBeenCalledWith(
      "[autumn] finalize failed",
      expect.anything(),
    );
  });

  it("charges an x402 payer, not the organization's credits", async () => {
    const payer = { maxUsd: 1, usedUsd: 0 };
    ok.mockResolvedValue({ data: "result", billing: { costUsd: 0.002 } });
    await charge({ ...customer, payer }, lookup, input, ok);
    expect(payer.usedUsd).toBeCloseTo(creditsForProviderUsd(0.002) / 1000);
    expect(autumn.check).not.toHaveBeenCalled();
    expect(balances.monthly).toBe(1000);
  });
});

describe("reserve and settle", () => {
  it("settles a reservation kept in Workflow state at the units used", async () => {
    // Workflow step state is structured-cloned between steps.
    const reservation = structuredClone(await reserve(customer, lookup, input));
    expect(reservation.holds.map((hold) => hold.featureId)).toEqual([
      AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
    ]);
    await settle(customer, reservation, {
      credits: lookup.credits({ rows: 1 }),
    });
    expect(balances.monthly).toBe(990);
  });
});
