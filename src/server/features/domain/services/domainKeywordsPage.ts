import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import { createDataforseoClient } from "@/server/lib/dataforseo";
import { buildCacheKey, getCached, setCached } from "@/server/lib/r2-cache";
import { parseResearchTargetOrThrow } from "@/server/lib/domainUtils";
import { buildRankedKeywordsScopeFilter } from "@/server/lib/dataforseo/researchScopeFilters";
import type { ResearchScope } from "@/shared/researchScope";
import { mapKeywordItem } from "@/server/features/domain/services/domainKeywordMapper";
import { computeHasMore } from "@/server/features/domain/services/pagination";
import {
  buildKeywordFilters,
  buildOrderBy,
  type DomainKeywordsSortMode,
  type DomainKeywordsSortOrder,
} from "@/server/features/domain/services/domainKeywordFilters";
import {
  DOMAIN_KEYWORDS_PAGE_SIZES,
  type DomainKeywordsFilters,
} from "@/types/schemas/domain";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";

const DOMAIN_KEYWORDS_PAGE_TTL_SECONDS = 12 * 60 * 60;

const domainKeywordsPageResultSchema = z.object({
  domain: z.string(),
  page: z.number(),
  pageSize: z.number(),
  totalCount: z.number().nullable(),
  hasMore: z.boolean(),
  keywords: z.array(
    z.object({
      keyword: z.string(),
      position: z.number().nullable(),
      searchVolume: z.number().nullable(),
      traffic: z.number().nullable(),
      cpc: z.number().nullable(),
      url: z.string().nullable(),
      relativeUrl: z.string().nullable(),
      keywordDifficulty: z.number().nullable(),
    }),
  ),
  fetchedAt: z.string(),
});

/**
 * The newest stored default keyword list (page 1, by traffic, no filters) of
 * a site in this market, of any age, at any page size. Reads the database only.
 */
export async function getSavedKeywordList(params: {
  organizationId: string;
  projectId: string;
  domain: string;
  locationCode: number;
  languageCode: string;
}) {
  const { organizationId, ...request } = params;
  const keys = await Promise.all(
    (["domain", "subdomains"] as const).flatMap((scope) =>
      DOMAIN_KEYWORDS_PAGE_SIZES.map((pageSize) =>
        keywordsPageKey(
          {
            ...request,
            scope,
            page: 1,
            pageSize,
            sortMode: "traffic",
            sortOrder: "desc",
            filters: {},
          },
          organizationId,
        ),
      ),
    ),
  );
  const parsed = domainKeywordsPageResultSchema.safeParse(
    (await SavedResultRepository.getNewest(params.projectId, keys))?.payload,
  );
  return parsed.success ? parsed.data : null;
}

type DomainKeywordsPageResult = z.infer<typeof domainKeywordsPageResultSchema>;

type KeywordsPageInput = {
  projectId: string;
  domain: string;
  scope?: ResearchScope;
  locationCode: number;
  languageCode: string;
  page: number;
  pageSize: number;
  sortMode: DomainKeywordsSortMode;
  sortOrder: DomainKeywordsSortOrder;
  filters: DomainKeywordsFilters;
  search?: string;
};

/** The page's cache key, which its saved results are stored under too. */
export function keywordsPageKey(
  input: KeywordsPageInput,
  organizationId: string,
) {
  const target = parseResearchTargetOrThrow(input.domain, input.scope);
  return buildCacheKey("domain:keywords-page", {
    organizationId,
    projectId: input.projectId,
    domain: target.hostname,
    scope: target.scope,
    path: target.path,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    page: input.page,
    pageSize: input.pageSize,
    sortMode: input.sortMode,
    sortOrder: input.sortOrder,
    filters: input.filters,
    search: input.search,
  });
}

export async function getKeywordsPage(
  input: KeywordsPageInput,
  billingCustomer: BillingCustomerContext,
): Promise<DomainKeywordsPageResult> {
  const target = parseResearchTargetOrThrow(input.domain, input.scope);
  const scopeFilter = buildRankedKeywordsScopeFilter(target);
  const offset = (input.page - 1) * input.pageSize;
  const orderBy = buildOrderBy(input.sortMode, input.sortOrder);
  const filters = buildKeywordFilters(input.filters, input.search, scopeFilter);

  const cacheKey = await keywordsPageKey(input, billingCustomer.organizationId);
  const cachedRaw = await getCached(cacheKey);
  const cached = domainKeywordsPageResultSchema.safeParse(cachedRaw);
  if (cached.success) {
    return cached.data;
  }

  const dataforseo = createDataforseoClient(billingCustomer);
  const response = await dataforseo.domain.rankedKeywords({
    target: target.hostname,
    locationCode: input.locationCode,
    languageCode: input.languageCode,
    limit: input.pageSize,
    itemTypes: ["organic"],
    offset,
    orderBy,
    filters: filters.length > 0 ? filters : undefined,
  });

  const keywords = response.items
    .map((item) => mapKeywordItem(item))
    .filter(
      (item): item is NonNullable<ReturnType<typeof mapKeywordItem>> =>
        item != null,
    );

  const totalCount = response.totalCount;
  const hasMore = computeHasMore(
    offset,
    response.items.length,
    totalCount,
    input.pageSize,
  );

  const result: DomainKeywordsPageResult = {
    domain: target.hostname,
    page: input.page,
    pageSize: input.pageSize,
    totalCount,
    hasMore,
    keywords,
    fetchedAt: new Date().toISOString(),
  };

  // waitUntil, not void: workerd cancels unregistered pending I/O once the
  // response is sent, so a fire-and-forget put never persists the cache.
  waitUntil(
    setCached(cacheKey, result, DOMAIN_KEYWORDS_PAGE_TTL_SECONDS).catch(
      (error) => {
        console.error("domain.keywords-page.cache-write failed:", error);
      },
    ),
  );

  return result;
}
