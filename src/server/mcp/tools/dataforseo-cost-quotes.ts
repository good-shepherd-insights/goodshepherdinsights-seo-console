import { prices, SERP_ANALYSIS_DEPTH } from "@/shared/prices";
import { BACKLINKS_FETCH_LIMIT } from "@/types/schemas/backlinks";

// The "~N credits" quotes in tool descriptions, from the same estimators and
// markup the metering seam charges with, so a price or markup change moves
// the quotes too. The keyword and market only fill the estimators' inputs.
const query = { keyword: "seo", locationCode: 2840, languageCode: "en" };

/** One research_keywords source call (suggestions, ideas or related). */
function labsResearchCredits(limit: number) {
  return prices.keywordIdeas.credits({ ...query, limit });
}

/** One get_serp_results keyword at a depth, on the high-priority queue. */
function serpCredits(depth: number) {
  return prices.serpSearch.credits({ ...query, depth });
}

const serpDefault = serpCredits(SERP_ANALYSIS_DEPTH);

// get_backlinks_overview: a summary and the top 100 referring domains, plus a
// year of daily history for a domain (history has no page form).
const backlinksTarget = { target: "example.com" };
const backlinksPageCredits =
  prices.backlinksSummary.credits(backlinksTarget) +
  prices.referringDomains.credits({
    ...backlinksTarget,
    limit: 100,
  });
// Any one-year span: buildBacklinksDateRange ends yesterday, a year back.
const backlinksHistoryCredits = prices.backlinksHistory.credits({
  ...backlinksTarget,
  dateFrom: "2025-12-10",
  dateTo: "2026-12-10",
});

// The Labs market for get_domain_overview and get_domain_keyword_suggestions.
const domainQuery = {
  target: "example.com",
  locationCode: query.locationCode,
  languageCode: query.languageCode,
};

export const DATAFORSEO_QUOTES = {
  // Auto mode blends suggestions and ideas at half the result limit each.
  researchSeedDefault: 2 * labsResearchCredits(75),
  researchSeed500: 2 * labsResearchCredits(250),
  // An obscure seed's fallback: one related call at the full result limit.
  researchFallbackMin: labsResearchCredits(150),
  researchFallbackMax: labsResearchCredits(500),
  researchGoogleAds: prices.adsKeywordIdeas.credits({ ...query, limit: 150 }),
  serpDefault,
  // Averaged over depths 20-100, since each call's credits are ceiled.
  serpPer10: ((serpCredits(100) - serpDefault) / 9).toFixed(1),
  backlinksOverviewDomain: backlinksPageCredits + backlinksHistoryCredits,
  backlinksOverviewPage: backlinksPageCredits,
  domainOverview: prices.domainOverview.credits(domainQuery),
  // DomainService.getSuggestedKeywords reads the top 100 ranked keywords.
  domainKeywordSuggestions: prices.rankedKeywords.credits({
    ...domainQuery,
    limit: 100,
  }),
  // get_backlinks_profile fetches once and slices every page from it.
  backlinksRowsFetch: prices.backlinks.credits({
    limit: BACKLINKS_FETCH_LIMIT,
  }),
} as const;
