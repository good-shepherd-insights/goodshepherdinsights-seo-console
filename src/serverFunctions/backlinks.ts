import { createServerFn } from "@tanstack/react-start";
import { BacklinksService } from "@/server/features/backlinks/services/BacklinksService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { savedResult } from "@/server/features/saved-results/savedResult";
import {
  BACKLINKS_DEFAULT_SORT,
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
 * A table tab is one saved run of its first BACKLINKS_FETCH_LIMIT rows, in
 * the tab's default sort with nothing filtered out (`run`). The client sorts,
 * filters, groups and pages it, so none of that reaches the saved key or the
 * provider. Copies saved under the earlier per-view keys (`before`, the tab's
 * default view) still open, free, until the next Run or Refresh.
 */
function savedTab<T extends { page: number; pageSize: number }>(
  data: T,
  run: Partial<T>,
  before: Partial<T>,
  limit = BACKLINKS_FETCH_LIMIT,
) {
  const { page: _page, pageSize: _pageSize, ...rest } = data;
  const request = { ...rest, ...run };
  const old = { ...rest, ...before };
  return {
    request,
    legacyRequests: [
      old,
      ...BACKLINKS_PAGE_SIZES.map((pageSize) => ({
        ...old,
        page: 1,
        pageSize,
      })),
    ],
    fetchInput: { ...data, ...run, page: 1, pageSize: limit },
  };
}

const tableDefault = (tab: "domains" | "pages") => ({
  sortField: BACKLINKS_DEFAULT_SORT[tab].field,
  sortOrder: BACKLINKS_DEFAULT_SORT[tab].order,
  filters: {},
});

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
    const defaultSort = {
      sortField: BACKLINKS_DEFAULT_SORT.backlinks.field,
      sortOrder: BACKLINKS_DEFAULT_SORT.backlinks.order,
      filters: {},
    };
    const tab = data.filters.domainFrom
      ? // Expanding one referring domain is its own click, capped at its pageSize.
        savedTab(data, {}, {}, data.pageSize)
      : // Every link, spam included, so each view can be derived from the run.
        savedTab(
          data,
          { ...defaultSort, mode: "as_is", hideSpam: false },
          { ...defaultSort, mode: "one_per_domain", hideSpam: true },
        );
    return savedResult({
      kind: "backlinks",
      context,
      target: data.target,
      request: tab.request,
      legacyRequests: tab.legacyRequests,
      fetch: () =>
        BacklinksService.profileBacklinksPage(tab.fetchInput, context, {
          hideSpam: tab.fetchInput.hideSpam ?? true,
        }),
    });
  });

export const getBacklinksReferringDomains = createServerFn({
  method: "POST",
})
  .middleware(requireProjectContext)
  .validator(referringDomainsPageRequestSchema)
  .handler(async ({ data, context }) => {
    const tab = savedTab(
      data,
      tableDefault("domains"),
      tableDefault("domains"),
    );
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
    const tab = savedTab(data, tableDefault("pages"), tableDefault("pages"));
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
