import { createServerFn } from "@tanstack/react-start";
import { BacklinksService } from "@/server/features/backlinks/services/BacklinksService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { savedResult } from "@/server/features/saved-results/savedResult";
import {
  BACKLINKS_FETCH_LIMIT,
  BACKLINKS_PAGE_SIZES,
  backlinksOverviewInputSchema,
  backlinksRowsPageRequestSchema,
  referringDomainsPageRequestSchema,
  topPagesPageRequestSchema,
} from "@/types/schemas/backlinks";

// Referring-domain scores aggregate multiple links and retain their own filters.
const WEB_SPAM_OPTIONS = { hideSpam: false };

/**
 * A table tab is one saved run of the first BACKLINKS_FETCH_LIMIT rows; the
 * client pages through it, so page and page size are kept out of the saved
 * key and the provider call. Copies saved per page before this still open.
 */
function savedTab<T extends { page: number; pageSize: number }>(
  data: T,
  limit = BACKLINKS_FETCH_LIMIT,
) {
  const { page: _page, pageSize: _pageSize, ...request } = data;
  return {
    request,
    legacyRequests: BACKLINKS_PAGE_SIZES.map((pageSize) => ({
      ...request,
      page: 1,
      pageSize,
    })),
    fetchInput: { ...data, page: 1, pageSize: limit },
  };
}

export const getBacklinksOverview = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(backlinksOverviewInputSchema)
  .handler(async ({ data, context }) => {
    const overview = await savedResult({
      kind: "backlinks_overview",
      context,
      target: data.target,
      request: data,
      fetch: async () =>
        (
          await BacklinksService.profileOverview(
            { target: data.target, scope: data.scope },
            context,
          )
        ).overview,
    });
    await DashboardToolRunService.recordBacklinksOverview(
      context.projectId,
      overview,
    );
    return overview;
  });

export const getBacklinksRows = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(backlinksRowsPageRequestSchema)
  .handler(async ({ data, context }) => {
    // Expanding one referring domain is its own click, capped at its pageSize.
    const tab = savedTab(
      data,
      data.filters.domainFrom ? data.pageSize : BACKLINKS_FETCH_LIMIT,
    );
    return savedResult({
      kind: "backlinks",
      context,
      target: data.target,
      request: tab.request,
      legacyRequests: tab.legacyRequests,
      fetch: () =>
        BacklinksService.profileBacklinksPage(tab.fetchInput, context, {
          hideSpam: data.hideSpam ?? true,
        }),
    });
  });

export const getBacklinksReferringDomains = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(referringDomainsPageRequestSchema)
  .handler(async ({ data, context }) => {
    const tab = savedTab(data);
    return savedResult({
      kind: "referring_domains",
      context,
      target: data.target,
      request: tab.request,
      legacyRequests: tab.legacyRequests,
      fetch: () =>
        BacklinksService.profileReferringDomainsPage(
          tab.fetchInput,
          context,
          WEB_SPAM_OPTIONS,
        ),
    });
  });

export const getBacklinksTopPages = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(topPagesPageRequestSchema)
  .handler(async ({ data, context }) => {
    const tab = savedTab(data);
    return savedResult({
      kind: "top_pages",
      context,
      target: data.target,
      request: tab.request,
      legacyRequests: tab.legacyRequests,
      fetch: () =>
        BacklinksService.profileTopPagesPage(tab.fetchInput, context),
    });
  });
