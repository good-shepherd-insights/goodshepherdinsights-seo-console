import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));

const { relatesToBusiness } = await import("./ActionPlanService");

describe("relatesToBusiness", () => {
  const words = new Set(["local", "seo", "marylandinsights", "hosting"]);

  it("keeps a search that shares a word with the business", () => {
    expect(relatesToBusiness("local seo baltimore", words)).toBe(true);
  });

  it("drops Google's own snippet text and other unrelated searches", () => {
    expect(
      relatesToBusiness("no information is available for this page.", words),
    ).toBe(false);
  });
});
