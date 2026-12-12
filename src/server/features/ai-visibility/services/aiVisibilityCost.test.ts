import { describe, expect, it, vi } from "vitest";
import { aiCostForAnswers } from "./aiVisibilityCost";
vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("../repositories/AiVisibilityRepository", () => ({
  AiVisibilityRepository: {},
}));
vi.mock("./aiVisibilityMutation", () => ({}));
const chatgpt = (count: number) => Array<"chatgpt">(count).fill("chatgpt");
// Real pricing functions and constants: only unused IO dependencies are mocked.
describe("AI collection estimates", () => {
  it("quotes hosted credits per answer, the same on Run now, with no provider cost", () => {
    for (const mode of ["queued", "live"] as const)
      expect(aiCostForAnswers(chatgpt(12), true, mode)).toEqual({
        costCredits: 60,
        costUsd: 0.06,
      });
    expect(aiCostForAnswers([], true, "queued")).toEqual({
      costCredits: 0,
      costUsd: 0,
    });
  });
  it("quotes self-hosted live answers for manual runs at the live price", () => {
    expect(aiCostForAnswers(chatgpt(3), false, "live").costUsd).toBe(0.012);
  });
  it("quotes self-hosted provider cost without markup or credits", () => {
    expect(aiCostForAnswers(chatgpt(3), false, "queued")).toEqual({
      costCredits: 0,
      costUsd: 0.0036,
    });
  });
  it("prices Claude and Perplexity at model API rates on every run", () => {
    for (const mode of ["queued", "live"] as const)
      expect(
        aiCostForAnswers(["claude", "perplexity"], false, mode).costUsd,
      ).toBe(0.22);
  });
});
