import { creditsForProviderUsd } from "@/shared/billing";
import type { CreditFeature } from "@/shared/billing-credit-features";

/**
 * Every paid action and what it costs, in credits. The server holds and
 * charges exactly `credits(input)` (server/billing/charge), and the UI shows
 * the same number before a click, so both import this table.
 *
 * DataForSEO prices are raw (pre-markup) USD upper bounds from DataForSEO's
 * per-account price table (the `price` object on the free GET
 * /v3/appendix/user_data), read Sep 2026, converted to credits by
 * creditsForProviderUsd. That table has only each endpoint's base price, so
 * per-page, per-depth and token-priced shapes are "measured": set from real
 * billed costs, which the free POST /v3/<api>/id_list returns per task. A
 * charge settles at the provider's real cost when that is lower, never higher,
 * so an undershoot here is a loss, logged as "estimate undershoot".
 */
export type PaidAction<I> = {
  /** Stable key, written on the usage record. */
  id: string;
  /** What the user started, e.g. "Backlinks summary". */
  label: string;
  creditFeature: CreditFeature;
  credits: (input: I) => number;
};

type PriceEntry = Omit<PaidAction<never>, "id">;

/** Keys the table so each entry's id is its key. */
function priceTable<T extends Record<string, PriceEntry>>(entries: T) {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- fromEntries drops the keys; each entry gains its own key as id
  return Object.fromEntries(
    Object.entries(entries).map(([id, entry]) => [id, { ...entry, id }]),
  ) as { [K in keyof T]: T[K] & { id: K & string } };
}

/** An action priced at a raw provider USD cost. */
function providerPriced<I = unknown>(
  label: string,
  creditFeature: CreditFeature,
  usd: (input: I) => number,
) {
  return {
    label,
    creditFeature,
    // NoInfer: a price that reads no input takes any, not the table's never.
    credits: (input: NoInfer<I>) => creditsForProviderUsd(usd(input)),
  };
}

/** A batch priced as the sum of its items, each charged as on its own. */
function each<I>(entry: { credits: (input: I) => number }) {
  return (inputs: readonly I[]) =>
    inputs.reduce((sum, input) => sum + entry.credits(input), 0);
}

// Request defaults the fetchers send, so a price reads the request as sent.
export const BACKLINKS_DEFAULT_LIMIT = 100;
// One SERP page of 10 by default: depth drives latency and cost, and a deeper
// request re-crawls from the top rather than extending a shallow one.
export const SERP_ANALYSIS_DEPTH = 10;
export const LLM_RESPONSE_WEB_SEARCH_DEFAULT = true;
/** DataForSEO bills SERPs in pages of 10; depth outside 10-100 is rejected. */
export function clampSerpDepth(depth: number): number {
  return Math.min(100, Math.max(10, depth));
}
export function resolveLlmMentionsLimit(limit?: number): number {
  return Math.min(1000, Math.max(1, Math.floor(limit ?? 100)));
}

// DataForSEO Labs (dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api):
// per task + per returned row, doubled with include_clickstream_data.
const LABS_TASK_USD = 0.012;
const LABS_ROW_USD = 0.00012;
// Keywords Data Google Ads, live mode (dataforseo.com/pricing/keywords-data/google-ads):
// one search_volume call covers up to 1,000 keywords.
const GOOGLE_ADS_LIVE_TASK_USD = 0.09;
// Backlinks API, uniform across endpoints (dataforseo.com/pricing/backlinks/backlinks).
const BACKLINKS_TASK_USD = 0.024;
const BACKLINKS_ROW_USD = 0.000036;
// Business Data (dataforseo.com/pricing/business-data/*). Task-queue posts
// run at priority 2, which doubles the standard-queue rates.
const BUSINESS_LISTINGS_TASK_USD = 0.012;
const BUSINESS_LISTINGS_ROW_USD = 0.00036;
const MY_BUSINESS_INFO_LIVE_USD = 0.0054;
// measured: billed per 20 rows of depth ($0.0054 at depth 10 and 20, $0.0108
// at 30, $0.027 at 100).
const QUESTIONS_ANSWERS_PER_20_USD = 0.0054;
// uncalibrated: the list prices undershoot the fixtures, which bill $0.00375
// (regular) and $0.01 (extended_reviews) for one depth-20 priority post.
const REVIEWS_PRIORITY_TASK_USD = 0.001;
const REVIEWS_PRIORITY_PER_10_USD = 0.0015;
const EXTENDED_REVIEWS_PRIORITY_PER_20_USD = 0.01;
const UPDATES_PRIORITY_TASK_USD = 0.003;
const UPDATES_PRIORITY_PER_10_USD = 0.0015;
// OnPage Lighthouse, live; fixtures show $0.00425 billed.
const LIGHTHOUSE_LIVE_USD = 0.005;
// Appendix goto URL converter: $0.001 per request of up to 100 URLs, from
// DataForSEO's Nov 30, 2026 pricing notice.
const GOTO_URL_CONVERTER_USD = 0.001;
// AI Optimization (dataforseo.com/pricing/ai-optimization/llm-mentions):
// $0.1 per request + $0.001 per row on every llm_mentions endpoint.
const LLM_MENTIONS_TASK_USD = 0.1;
const LLM_MENTIONS_ROW_USD = 0.001;
// measured: the aggregate endpoints and top_pages return one row, $0.101.
const LLM_MENTIONS_ONE_ROW_USD = LLM_MENTIONS_TASK_USD + LLM_MENTIONS_ROW_USD;
// measured, token-priced: $0.0006 + the model's own bill at the 4096-token
// output cap, padded ~1.25x without web search and ~1.3x with it. Measured
// bills: gpt-5 $0.072 / $0.042, claude-sonnet-4-5 $0.142 / $0.062,
// gemini-2.5-pro $0.085 / $0.042, sonar-reasoning-pro $0.028.
const LLM_RESPONSE_USD = {
  chat_gpt: { webSearch: 0.09, noSearch: 0.05 },
  claude: { webSearch: 0.18, noSearch: 0.08 },
  gemini: { webSearch: 0.11, noSearch: 0.05 },
  perplexity: { webSearch: 0.04, noSearch: 0.04 },
};
// SERP Google Maps and Local Finder, live. measured: Maps bills one request
// through depth 100; Local Finder bills every page of 10 at the first-page rate.
const LOCAL_SERP_PAGE_USD = 0.002;
// SERP Google Maps, queued at high priority. measured: $0.0012 per task.
const LOCAL_SERP_TASK_USD = 0.0012;
// SERP task queue, standard priority: the first page of 10 results, and each
// further page at 75% of it.
const QUEUED_BASE_PAGE_COST_USD = 0.0006;
const QUEUED_EXTRA_PAGE_COST_USD = 0.00045;
/**
 * One AI answer (ChatGPT, Gemini, AI Overviews, AI Mode), whether queued,
 * scheduled or Run now: the standard-queue raw cost (one SERP page plus the
 * overview load). A live answer costs DataForSEO AI_LIVE_ANSWER_USD, under
 * this price after markup, so Run now is not sold at a loss.
 */
export const AI_ANSWER_USD = 0.0012;
/** Raw USD for one live answer: a self-hosted Run now's own DataForSEO cost. */
export const AI_LIVE_ANSWER_USD = 0.004;

// Cloudflare Browser Run bills browser time at $0.09 an hour. Every attempt is
// billed as its full timeout, not its measured time, so one attempt has one
// fixed price and the low end of the estimate is exact.
export const CLOUDFLARE_RENDER_TIMEOUT_MS = 20_000;
const CLOUDFLARE_USD_PER_BROWSER_HOUR = 0.09;
const CLOUDFLARE_USD_PER_ATTEMPT =
  (CLOUDFLARE_RENDER_TIMEOUT_MS / 3_600_000) * CLOUDFLARE_USD_PER_BROWSER_HOUR;
// What one Context.dev credit costs OpenSEO (the Pro plan's included rate).
// One scrape is one credit.
export const CONTEXT_USD_PER_CREDIT = 0.0009;

/** Provider units a rendered audit used, counted per crawl chunk. */
export type RenderUsage = {
  cloudflareAttempts: number;
  contextCredits: number;
};

export function renderUsageCredits(usage: RenderUsage): number {
  return creditsForProviderUsd(
    usage.cloudflareAttempts * CLOUDFLARE_USD_PER_ATTEMPT +
      usage.contextCredits * CONTEXT_USD_PER_CREDIT,
  );
}

/**
 * Usage-credit range for rendering up to `maxPages` pages. The low end renders
 * every page on Cloudflare, which is what most sites cost. The high end is
 * every page falling back to Context after its Cloudflare attempt.
 */
export function estimateRenderingCredits(maxPages: number) {
  return {
    low: renderUsageCredits({
      cloudflareAttempts: maxPages,
      contextCredits: 0,
    }),
    high: renderUsageCredits({
      cloudflareAttempts: maxPages,
      contextCredits: maxPages,
    }),
  };
}

/**
 * DataForSEO cost for one standard-queue organic SERP read at the given depth,
 * plus the first-page price resolve_poisoned_results adds to every task.
 */
function costPerSerpRead(depth: number): number {
  const pages = depth / 10;
  return (
    2 * QUEUED_BASE_PAGE_COST_USD + (pages - 1) * QUEUED_EXTRA_PAGE_COST_USD
  );
}

// Google Organic bills 5x when the keyword contains an advanced search
// operator (docs.dataforseo.com/v3/serp/google/organic/live/advanced). The
// docs say "contains", so match anywhere: a false match only over-holds.
const SERP_OPERATOR_KEYWORD =
  /(allinanchor|allintext|allintitle|allinurl|cache|define|definition|filetype|id|inanchor|info|intext|intitle|inurl|link|site):/i;

function serpKeywordCostMultiplier(keyword: string) {
  return SERP_OPERATOR_KEYWORD.test(keyword) ? 5 : 1;
}

/** One standard-queue SERP read; a partial page of 10 bills as a full page. */
function serpUsd(depth: number, keyword: string) {
  return (
    costPerSerpRead(Math.ceil(depth / 10) * 10) *
    serpKeywordCostMultiplier(keyword)
  );
}

function labsUsd(rows: number, clickstream?: boolean) {
  return (LABS_TASK_USD + rows * LABS_ROW_USD) * (clickstream ? 2 : 1);
}

function backlinksUsd(rows: number) {
  return BACKLINKS_TASK_USD + rows * BACKLINKS_ROW_USD;
}

function daysInclusive(from: string, to: string) {
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return Math.max(1, Math.floor(ms / 86_400_000) + 1);
}

type Rows = { limit: number };
type OptionalRows = { limit?: number };
type LabsRows = { limit: number; includeClickstreamData?: boolean };
type SerpSearch = { keyword: string; depth?: number; finalUrls?: boolean };
type LocalSerpSearch = { searchType: "maps" | "local_finder"; depth: number };

const serpSearch = providerPriced(
  "SERP search",
  "keyword_research",
  // High priority doubles the standard-queue rate; finalUrls searches go on
  // the standard queue.
  (input: SerpSearch) =>
    (input.finalUrls ? 1 : 2) *
    serpUsd(clampSerpDepth(input.depth ?? SERP_ANALYSIS_DEPTH), input.keyword),
);
const localSerp = providerPriced(
  "Local search",
  "local_seo",
  (input: LocalSerpSearch) =>
    input.searchType === "maps"
      ? LOCAL_SERP_PAGE_USD
      : Math.ceil(input.depth / 10) * LOCAL_SERP_PAGE_USD,
);
/** Raw USD for one live LLM response at the 4096-token output cap. */
export function llmResponseUsd(
  modelSlug: keyof typeof LLM_RESPONSE_USD,
  webSearch: boolean,
) {
  const price = LLM_RESPONSE_USD[modelSlug];
  return webSearch ? price.webSearch : price.noSearch;
}
const llmResponse = providerPriced(
  "AI prompt response",
  "ai_prompt_responses",
  (input: { modelSlug: keyof typeof LLM_RESPONSE_USD; webSearch?: boolean }) =>
    llmResponseUsd(
      input.modelSlug,
      input.webSearch ?? LLM_RESPONSE_WEB_SEARCH_DEFAULT,
    ),
);
const aiMentions = providerPriced(
  "AI mentions",
  "ai_citations",
  (input: OptionalRows) =>
    LLM_MENTIONS_TASK_USD +
    resolveLlmMentionsLimit(input.limit) * LLM_MENTIONS_ROW_USD,
);
/** The most model-led research (its model steps and searches) charges. */
const RESEARCH_CREDITS = 25;
/** ChatGPT prompts AI prompt research reads per keyword. */
export const AI_PROMPT_RESEARCH_LIMIT = 100;
/** A Context web research call, from its upper bound in Context credits. */
function contextPriced<I>(label: string, contextCredits: (input: I) => number) {
  return providerPriced(
    label,
    "web_research",
    (input: I) => contextCredits(input) * CONTEXT_USD_PER_CREDIT,
  );
}

export const prices = priceTable({
  businessListings: providerPriced(
    "Business listings",
    "local_seo",
    (input: Rows) =>
      BUSINESS_LISTINGS_TASK_USD + input.limit * BUSINESS_LISTINGS_ROW_USD,
  ),
  businessQuestions: providerPriced(
    "Business questions",
    "local_seo",
    (input: { depth: number }) =>
      Math.ceil(input.depth / 20) * QUESTIONS_ANSWERS_PER_20_USD,
  ),
  businessInfo: providerPriced(
    "Business profile",
    "local_seo",
    () => MY_BUSINESS_INFO_LIVE_USD,
  ),
  businessReviews: providerPriced(
    "Business reviews",
    "local_seo",
    (input: { depth: number; includeOtherSources?: boolean }) =>
      input.includeOtherSources
        ? Math.ceil(input.depth / 20) * EXTENDED_REVIEWS_PRIORITY_PER_20_USD
        : REVIEWS_PRIORITY_TASK_USD +
          Math.ceil(input.depth / 10) * REVIEWS_PRIORITY_PER_10_USD,
  ),
  businessUpdates: providerPriced(
    "Business updates",
    "local_seo",
    (input: { depth: number }) =>
      UPDATES_PRIORITY_TASK_USD +
      Math.ceil(input.depth / 10) * UPDATES_PRIORITY_PER_10_USD,
  ),
  backlinksSummary: providerPriced("Backlinks summary", "backlinks", () =>
    backlinksUsd(1),
  ),
  backlinks: providerPriced("Backlinks", "backlinks", (input: OptionalRows) =>
    backlinksUsd(input.limit ?? BACKLINKS_DEFAULT_LIMIT),
  ),
  referringDomains: providerPriced(
    "Referring domains",
    "backlinks",
    (input: OptionalRows) =>
      backlinksUsd(input.limit ?? BACKLINKS_DEFAULT_LIMIT),
  ),
  backlinkPages: providerPriced(
    "Backlinked pages",
    "backlinks",
    (input: OptionalRows) =>
      backlinksUsd(input.limit ?? BACKLINKS_DEFAULT_LIMIT),
  ),
  backlinksHistory: providerPriced(
    "Backlinks history",
    "backlinks",
    (input: { dateFrom: string; dateTo: string }) =>
      backlinksUsd(daysInclusive(input.dateFrom, input.dateTo)),
  ),
  relatedKeywords: providerPriced(
    "Related keywords",
    "keyword_research",
    (input: LabsRows) => labsUsd(input.limit, input.includeClickstreamData),
  ),
  keywordSuggestions: providerPriced(
    "Keyword suggestions",
    "keyword_research",
    (input: LabsRows) => labsUsd(input.limit, input.includeClickstreamData),
  ),
  keywordIdeas: providerPriced(
    "Keyword ideas",
    "keyword_research",
    (input: LabsRows) => labsUsd(input.limit, input.includeClickstreamData),
  ),
  adsKeywordIdeas: providerPriced(
    "Google Ads keyword ideas",
    "keyword_research",
    () => GOOGLE_ADS_LIVE_TASK_USD,
  ),
  adsSearchVolume: providerPriced(
    "Google Ads search volume",
    "keyword_research",
    () => GOOGLE_ADS_LIVE_TASK_USD,
  ),
  domainOverview: providerPriced("Domain overview", "domain_overview", () =>
    labsUsd(1),
  ),
  rankedKeywords: providerPriced(
    "Ranked keywords",
    "domain_overview",
    (input: Rows) => labsUsd(input.limit),
  ),
  topPages: providerPriced("Top pages", "domain_overview", (input: Rows) =>
    labsUsd(input.limit),
  ),
  keywordOverview: providerPriced(
    "Keyword metrics",
    "rank_tracking",
    (input: {
      keywords: readonly string[];
      includeClickstreamData?: boolean;
    }) => labsUsd(input.keywords.length, input.includeClickstreamData),
  ),
  serpCompetitors: providerPriced(
    "SERP competitors",
    "keyword_research",
    (input: Rows) => labsUsd(input.limit),
  ),
  serpSearch,
  serpSearches: { ...serpSearch, credits: each(serpSearch) },
  rankCheck: providerPriced(
    "Rank check",
    "rank_tracking",
    (input: { depth: number; tasks: readonly { keyword: string }[] }) =>
      input.tasks.reduce(
        (sum, task) => sum + serpUsd(clampSerpDepth(input.depth), task.keyword),
        0,
      ),
  ),
  gotoUrls: providerPriced(
    "Result URL lookup",
    "rank_tracking",
    () => GOTO_URL_CONVERTER_USD,
  ),
  localSerp,
  localSerps: { ...localSerp, credits: each(localSerp) },
  localRankCheck: providerPriced(
    "Local rank check",
    "local_seo",
    (input: { locationCoordinates: readonly unknown[] }) =>
      input.locationCoordinates.length * LOCAL_SERP_TASK_USD,
  ),
  lighthouse: providerPriced(
    "Lighthouse",
    "site_audit",
    () => LIGHTHOUSE_LIVE_USD,
  ),
  aiMentions,
  aiMentionMetrics: providerPriced(
    "AI mention metrics",
    "ai_citations",
    () => LLM_MENTIONS_ONE_ROW_USD,
  ),
  aiCitedPages: providerPriced(
    "AI cited pages",
    "ai_citations",
    () => LLM_MENTIONS_ONE_ROW_USD,
  ),
  aiCrossMentionMetrics: providerPriced(
    "AI mention comparison",
    "ai_citations",
    () => LLM_MENTIONS_ONE_ROW_USD,
  ),
  llmResponse,
  /** AI visibility answers, one per task, at one price however they run. */
  aiAnswers: providerPriced(
    "AI answers",
    "ai_prompt_responses",
    (answers: readonly unknown[]) => answers.length * AI_ANSWER_USD,
  ),
  // Context web research, upper bounds in Context credits
  // (docs.context.dev/account/credits); a charge settles at what Context reports.
  /** 1 per 10 results, +1 per 10 with highlights, +1 per result with Markdown. */
  webSearch: contextPriced(
    "Web search",
    (input: { numResults: number; includeContent: boolean }) =>
      2 * Math.ceil(input.numResults / 10) +
      (input.includeContent ? input.numResults : 0),
  ),
  /** 1 base (Markdown, HTML, screenshot or parser), +1 highlights, +4 JSON extraction. */
  webScrape: contextPriced(
    "Page scrape",
    (input: { query?: string; hasJsonSchema?: boolean }) =>
      1 + (input.query ? 1 : 0) + (input.hasJsonSchema ? 4 : 0),
  ),
  /** 1, or 2 with a search phrase. */
  webMap: contextPriced("Website map", (input: { search?: string }) =>
    input.search ? 2 : 1,
  ),
  /** 1 per successful page. */
  webCrawl: contextPriced(
    "Website crawl",
    (input: { maxPages: number }) => input.maxPages,
  ),
  /** 1 per 10 articles; an empty page is free. */
  newsSearch: contextPriced("News search", (input: { limit: number }) =>
    Math.ceil(input.limit / 10),
  ),
  brandProfile: contextPriced("Brand profile", () => 10),
  /** 2 per non-empty page in fast mode, 10 in ultra; empty pages are free. */
  companySearch: contextPriced(
    "Company search",
    (input: { mode: "fast" | "ultra" }) => (input.mode === "ultra" ? 10 : 2),
  ),
  /** 10 per non-empty page in fast or explicit mode, 50 in ultra; empty pages are free. */
  peopleSearch: contextPriced(
    "People search",
    (input: { mode: "fast" | "ultra" }) => (input.mode === "ultra" ? 50 : 10),
  ),
  /** 20 per matched candidate; not_found is free. */
  personEnrich: contextPriced("Person lookup", () => 20),
  styleguide: contextPriced("Website styleguide", () => 10),
  /** 10 for fast, 100 for ultra. */
  webAnswers: contextPriced(
    "Web research answer",
    (input: { mode: "fast" | "ultra" }) => (input.mode === "ultra" ? 100 : 10),
  ),
  /**
   * Model-led research (website research, prompt ideas): its model steps and
   * searches, settled at what they cost, up to this cap.
   */
  research: {
    label: "AI research",
    creditFeature: "keyword_research",
    credits: () => RESEARCH_CREDITS,
  },
  /** AI prompt research: the prompt data at its limit, plus the research cap. */
  promptResearch: {
    label: "AI prompt research",
    creditFeature: "ai_citations",
    credits: () =>
      aiMentions.credits({ limit: AI_PROMPT_RESEARCH_LIMIT }) +
      RESEARCH_CREDITS,
  },
  /**
   * A hosted rendered audit: held when it starts and the most it charges,
   * twice the Cloudflare-only estimate. Most pages render on Cloudflare, so
   * this covers almost every audit without holding the Context worst case;
   * it settles at renderUsageCredits of what rendered.
   */
  auditRendering: {
    label: "Rendered audit",
    creditFeature: "site_audit",
    credits: (input: { maxPages: number }) =>
      estimateRenderingCredits(input.maxPages).low * 2,
  },
});

/** Mention rows a brand lookup reads per platform. */
export const BRAND_LOOKUP_MENTIONS_PER_PLATFORM = 100;
/**
 * Most a brand lookup charges: per platform (ChatGPT and Google) its metrics,
 * cited pages and mentions calls, plus one comparison call each with
 * competitors. Each call is its own charge, so the sum matches them.
 */
export function brandLookupCredits(withCompetitors: boolean): number {
  const perPlatform =
    prices.aiMentionMetrics.credits(undefined) +
    prices.aiCitedPages.credits(undefined) +
    prices.aiMentions.credits({ limit: BRAND_LOOKUP_MENTIONS_PER_PLATFORM }) +
    (withCompetitors ? prices.aiCrossMentionMetrics.credits(undefined) : 0);
  return 2 * perPlatform;
}
