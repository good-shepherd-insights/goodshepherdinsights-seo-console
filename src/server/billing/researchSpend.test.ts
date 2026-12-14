import { beforeEach, describe, expect, it, vi } from "vitest";

const { reserve, finalize } = vi.hoisted(() => ({
  reserve: vi.fn(),
  finalize: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));
vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: async () => true,
}));
vi.mock("@/server/billing/charge/holds", () => ({
  holdQuote: reserve,
  finalizeHold: finalize,
}));
vi.mock("@/server/lib/posthog", () => ({ captureServerEvent: vi.fn() }));

import { chargeResearch } from "./researchSpend";
import { creditsForProviderUsd } from "@/shared/billing";
import { prices } from "@/shared/prices";
import { customer } from "@/server/features/ai-visibility/services/aiVisibilityTestFixtures";

const hold = { lockId: "lock", featureId: "usage_credits", credits: 1000 };
const quote = prices.research.credits();
const options = {
  detail: "example.com",
  creditFeature: "ai_prompt_responses" as const,
};

beforeEach(() => {
  reserve.mockResolvedValue([hold]);
  finalize.mockResolvedValue({ landed: true });
});

describe("chargeResearch", () => {
  it.each([
    { costUsd: [0.001, 0.002], charged: creditsForProviderUsd(0.003) },
    { costUsd: [1], charged: quote },
  ])(
    "holds the quote and charges once, the lower of $costUsd USD and the quote",
    async ({ costUsd, charged }) => {
      const result = await chargeResearch(
        customer,
        prices.research,
        options,
        (spend) => {
          costUsd.forEach(spend);
          return Promise.resolve("done");
        },
      );

      expect(result).toBe("done");
      expect(reserve).toHaveBeenCalledWith(
        expect.objectContaining({ credits: quote }),
      );
      expect(finalize).toHaveBeenCalledOnce();
      expect(finalize).toHaveBeenCalledWith(
        hold,
        charged,
        expect.objectContaining({ action: "research", ...options }),
      );
    },
  );

  it("releases the hold when the research fails, whatever it spent", async () => {
    await expect(
      chargeResearch(customer, prices.research, options, (spend) => {
        spend(0.01);
        return Promise.reject(new Error("model failed"));
      }),
    ).rejects.toThrow("model failed");

    expect(finalize).toHaveBeenCalledOnce();
    expect(finalize).toHaveBeenCalledWith(hold, 0, expect.anything());
  });
});
