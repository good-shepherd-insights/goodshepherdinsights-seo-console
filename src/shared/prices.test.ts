import { describe, expect, it } from "vitest";
import { creditsForProviderUsd } from "@/shared/billing";
import { prices } from "@/shared/prices";
import { estimateRankCheckCredits } from "@/shared/rank-tracking";

describe("prices", () => {
  it.each([
    {
      name: "Labs research, 500 rows with clickstream (incident shape)",
      credits: prices.relatedKeywords.credits({
        limit: 500,
        includeClickstreamData: true,
      }),
      expected: 504,
    },
    {
      name: "Labs research, default 150 rows",
      credits: prices.keywordSuggestions.credits({ limit: 150 }),
      expected: 105,
    },
    {
      name: "SERP search at the default depth (page 1), poisoned-page check included",
      credits: prices.serpSearch.credits({ keyword: "seo" }),
      expected: 9,
    },
    {
      name: "SERP search with final URLs (standard queue, half the rate)",
      credits: prices.serpSearch.credits({ keyword: "seo", finalUrls: true }),
      expected: 5,
    },
    {
      name: "SERP search at depth 20",
      credits: prices.serpSearch.credits({ keyword: "seo", depth: 20 }),
      expected: 12,
    },
    {
      name: "SERP search at depth 100",
      credits: prices.serpSearch.credits({ keyword: "seo", depth: 100 }),
      expected: 37,
    },
    {
      name: "SERP search for a keyword with a search operator (billed 5x)",
      credits: prices.serpSearch.credits({ keyword: "site:example.com seo" }),
      expected: 42,
    },
    {
      name: "Lighthouse run",
      credits: prices.lighthouse.credits({}),
      expected: 18,
    },
    {
      name: "backlinks history over one year",
      credits: prices.backlinksHistory.credits({
        dateFrom: "2025-09-09",
        dateTo: "2026-09-08",
      }),
      expected: 130,
    },
    {
      name: "one AI answer, at today's queued price however it runs",
      credits: prices.aiAnswers.credits([{}]),
      expected: 5,
    },
    {
      name: "100 AI answers, one rounding for the batch",
      credits: prices.aiAnswers.credits(Array.from({ length: 100 })),
      expected: 420,
    },
  ])("$name", ({ credits, expected }) => {
    expect(credits).toBe(expected);
  });

  // Real bills read from DataForSEO's id_list and fixtures.
  it.each([
    {
      name: "reviews, depth 20",
      credits: prices.businessReviews.credits({ depth: 20 }),
      billedUsd: 0.00375,
    },
    {
      name: "extended reviews, depth 20",
      credits: prices.businessReviews.credits({
        depth: 20,
        includeOtherSources: true,
      }),
      billedUsd: 0.01,
    },
    {
      name: "Q&A at depth 10",
      credits: prices.businessQuestions.credits({ depth: 10 }),
      billedUsd: 0.0054,
    },
    {
      name: "Q&A at depth 30",
      credits: prices.businessQuestions.credits({ depth: 30 }),
      billedUsd: 0.0108,
    },
    {
      name: "Local Finder at depth 100",
      credits: prices.localSerp.credits({
        searchType: "local_finder",
        depth: 100,
      }),
      billedUsd: 0.02,
    },
    {
      name: "Maps tasks queued at high priority",
      credits: prices.localRankCheck.credits({
        locationCoordinates: ["1,1,13z", "2,2,13z"],
      }),
      billedUsd: 0.0024,
    },
    {
      name: "rank check read at depth 40, poisoned-page check included",
      credits: prices.rankCheck.credits({
        tasks: [{ keyword: "x" }],
        depth: 40,
      }),
      billedUsd: 0.00255,
    },
    {
      name: "rank check read of an operator keyword, poisoned-page check included",
      credits: prices.rankCheck.credits({
        tasks: [{ keyword: "site:x.com x" }],
        depth: 10,
      }),
      billedUsd: 0.006,
    },
    {
      name: "Claude response with web search",
      credits: prices.llmResponse.credits({
        modelSlug: "claude",
        webSearch: true,
      }),
      billedUsd: 0.142357,
    },
  ])("holds at least the measured bill: $name", ({ credits, billedUsd }) => {
    expect(credits).toBeGreaterThanOrEqual(creditsForProviderUsd(billedUsd));
  });

  it("does not sell a live AI answer below DataForSEO's $0.004", () => {
    expect(prices.aiAnswers.credits([{}])).toBeGreaterThan(0.004 * 1000);
  });

  it("prices a queued rank check post the way the rank check estimate does", () => {
    // Operator keywords bill 5x, so approvals must see the same mix.
    const keywords = Array.from({ length: 100 }, (_, i) =>
      i % 10 === 0 ? `site:example.com kw ${i}` : `kw ${i}`,
    );
    const post = prices.rankCheck.credits({
      tasks: keywords.map((keyword) => ({ keyword })),
      depth: 20,
    });
    // The estimate is the worst case: two reads.
    expect(2 * post).toBe(
      estimateRankCheckCredits(keywords, "desktop", 20).costCredits,
    );
  });
});
