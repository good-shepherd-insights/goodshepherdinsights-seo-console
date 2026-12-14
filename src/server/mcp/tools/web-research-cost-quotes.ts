import { prices } from "@/shared/prices";

/** The "~N credits" quotes in web research tool descriptions, for typical calls. */
export const WEB_RESEARCH_QUOTES = {
  search: prices.webSearch.credits({ numResults: 10, includeContent: false }),
  searchWithContent: prices.webSearch.credits({
    numResults: 10,
    includeContent: true,
  }),
  scrape: prices.webScrape.credits({}),
  scrapeWithQuery: prices.webScrape.credits({ query: "q" }),
  scrapeWithJson: prices.webScrape.credits({ hasJsonSchema: true }),
  map: prices.webMap.credits({}),
  mapWithSearch: prices.webMap.credits({ search: "q" }),
  crawl10: prices.webCrawl.credits({ maxPages: 10 }),
  news10: prices.newsSearch.credits({ limit: 10 }),
  brand: prices.brandProfile.credits(undefined),
  companySearchFast: prices.companySearch.credits({ mode: "fast" }),
  companySearchUltra: prices.companySearch.credits({ mode: "ultra" }),
  peopleSearchFast: prices.peopleSearch.credits({ mode: "fast" }),
  peopleSearchUltra: prices.peopleSearch.credits({ mode: "ultra" }),
  peopleEnrich: prices.personEnrich.credits(undefined),
  styleguide: prices.styleguide.credits(undefined),
  answersFast: prices.webAnswers.credits({ mode: "fast" }),
  answersUltra: prices.webAnswers.credits({ mode: "ultra" }),
} as const;
