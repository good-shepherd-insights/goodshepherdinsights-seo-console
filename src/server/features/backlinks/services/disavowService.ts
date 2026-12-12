import { sortBy } from "remeda";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import { BacklinksService } from "@/server/features/backlinks/services/BacklinksService";
import { dataforseoPricing } from "@/server/lib/dataforseo/pricing";
import { creditsForProviderUsd } from "@/shared/billing";
import { collectSpamDomains } from "@/shared/disavow";
import {
  DEFAULT_BACKLINKS_SPAM_THRESHOLD,
  type BacklinksLookupInput,
} from "@/types/schemas/backlinks";

// DataForSEO's referring_domains maximum per request. Only the disavow builder
// asks for pages this large; the table stays on BACKLINKS_PAGE_SIZES.
const DISAVOW_PAGE_SIZE = 1000;
// 20,000 flagged domains; past that the result says it was capped.
const DISAVOW_MAX_PAGES = 20;

/**
 * Credits for one 1,000-row page, from the same pricing and markup the charge
 * uses. The count of spam-flagged domains is unknown before fetching, so the
 * page count is bounded by all referring domains (or the cap when unknown).
 * Pages fetched in the last 6 hours come from cache at no charge.
 */
export function estimateSpamReferringDomainsCredits(
  referringDomains: number | null,
) {
  const creditsPerPage = creditsForProviderUsd(
    dataforseoPricing.backlinks.referringDomains({
      target: "",
      limit: DISAVOW_PAGE_SIZE,
    }),
  );
  const maxPages =
    referringDomains == null
      ? DISAVOW_MAX_PAGES
      : Math.min(
          DISAVOW_MAX_PAGES,
          Math.max(1, Math.ceil(referringDomains / DISAVOW_PAGE_SIZE)),
        );
  return {
    creditsPerPage,
    pageSize: DISAVOW_PAGE_SIZE,
    minCredits: creditsPerPage,
    maxPages,
    maxCredits: creditsPerPage * maxPages,
  };
}

/**
 * Every referring domain with a spam score at or above the threshold, through
 * the referring-domains page source and its cache, independent of the table's
 * filters and paging.
 */
export async function collectSpamReferringDomains(
  input: BacklinksLookupInput,
  billingCustomer: BillingCustomerContext,
) {
  const rows: Array<{ domain: string | null; spamScore: number | null }> = [];
  let page = 0;
  let hasMore = true;
  let totalCount: number | null = null;
  while (hasMore && page < DISAVOW_MAX_PAGES) {
    page += 1;
    const result = await BacklinksService.profileReferringDomainsPage(
      {
        target: input.target,
        scope: input.scope,
        page,
        pageSize: DISAVOW_PAGE_SIZE,
        sortField: "spamScore",
        sortOrder: "desc",
        filters: { minSpamScore: DEFAULT_BACKLINKS_SPAM_THRESHOLD },
      },
      billingCustomer,
      { hideSpam: false },
    );
    rows.push(...result.rows);
    hasMore = result.hasMore && result.rows.length > 0;
    totalCount = result.totalCount;
  }
  return {
    domains: sortBy(
      collectSpamDomains(rows).map((row) => row.domain),
      (domain) => domain,
    ),
    totalCount,
    pagesFetched: page,
    /** True when the page cap stopped the fetch with domains left. */
    capped: hasMore,
  };
}
