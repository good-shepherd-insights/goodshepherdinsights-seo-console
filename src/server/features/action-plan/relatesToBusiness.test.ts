import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {} }));

const { isTypedSearch, relatesToBusiness, withoutSnippetSteps } =
  await import("./ActionPlanService");

describe("relatesToBusiness", () => {
  const words = new Set(["local", "seo", "marylandinsights", "hosting"]);

  it("keeps a search that shares a word with the business", () => {
    expect(relatesToBusiness("local seo baltimore", words)).toBe(true);
  });

  it("drops Google's own snippet text, even when the business uses its words", () => {
    const query = "no information is available for this page.";
    expect(isTypedSearch(query)).toBe(false);
    expect(
      relatesToBusiness(query, new Set(["information", "page", "seo"])),
    ).toBe(false);
    expect(isTypedSearch("local seo baltimore")).toBe(true);
  });

  it("removes snippet steps from a plan saved before the check", () => {
    const steps = [
      { key: "page_one:no information is available for this page." },
      { key: "page_one:local seo" },
      { key: "audit" },
    ];
    expect(withoutSnippetSteps(steps).map(({ key }) => key)).toEqual([
      "page_one:local seo",
      "audit",
    ]);
  });
});
