import { useMemo } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import { paidHeaders } from "@/client/components/SavedResult";
import type {
  BacklinksPageProps,
  BacklinksReferringDomainsData,
  BacklinksRowsPageData,
  BacklinksSearchState,
  BacklinksTopPagesData,
} from "./backlinksPageTypes";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import {
  getBacklinksOverview,
  getBacklinksReferringDomains,
  getBacklinksRows,
  getBacklinksTopPages,
} from "@/serverFunctions/backlinks";
import {
  BACKLINKS_DEFAULT_SORT,
  backlinksRowsSortFieldSchema,
  sliceBacklinksPage,
  referringDomainsSortFieldSchema,
  topPagesSortFieldSchema,
  type BacklinksSortOrder,
} from "@/types/schemas/backlinks";
import {
  toBacklinksFiltersPayload,
  backlinksFilterBudgetError,
  toReferringDomainsFiltersPayload,
  toTopPagesFiltersPayload,
} from "./backlinksFilterTypes";
import type { BacklinksFiltersState } from "./useBacklinksFilters";
import { toScopeSearchParam } from "@/shared/researchScope";
import { hidesSpam } from "@/client/features/backlinks/backlinksPageUtils";
import {
  deriveReferringDomains,
  deriveRows,
  deriveTopPages,
} from "./backlinksLocalView";

type UseBacklinksPageDataArgs = {
  projectId: string;
  searchState: BacklinksSearchState;
  filters: BacklinksFiltersState;
};

// Five-minute client staleness on top of the server's 6h R2 cache, so window
// refocus doesn't re-run the server functions for bytes that can't change.
const BACKLINKS_QUERY_STALE_TIME_MS = 5 * 60 * 1000;
// Billed: a failed fetch is never re-bought without the user asking.
const BILLED_QUERY = {
  retry: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
} as const;

function getBacklinksErrorMessage(
  error: unknown,
  fallback: string,
): string | null {
  if (!error) return null;
  if (getErrorCode(error) === "VALIDATION_ERROR") {
    return "Enter a valid domain or page URL.";
  }

  return getStandardErrorMessage(error, fallback);
}

/**
 * Maps the URL's sort/order params to a request's sortField/sortOrder pair.
 * The sort param is checked against the tab's allowed sort fields; anything
 * unexpected falls back to the tab's default sort.
 */
function toSort<T extends string>(
  sortParam: string | undefined,
  orderParam: BacklinksSortOrder | undefined,
  allowedFields: readonly T[],
  fallback: { field: T; order: BacklinksSortOrder },
): { field: T; order: BacklinksSortOrder } {
  const field = sortParam
    ? allowedFields.find((candidate) => candidate === sortParam)
    : undefined;
  if (!field) return fallback;
  return { field, order: orderParam ?? "desc" };
}

export function useBacklinksPageData({
  projectId,
  searchState,
  filters,
}: UseBacklinksPageDataArgs) {
  const searchCardInitialValues = useMemo(
    () => ({
      target: searchState.target,
      scope: searchState.scope,
    }),
    [searchState.scope, searchState.target],
  );

  const { target, scope, tab, page, pageSize, sort, order, view } = searchState;
  const rowsMode = view === "all" ? "as_is" : "one_per_domain";
  const targetReady = Boolean(target);
  const baseQueryKeyParts = [projectId, scope, target] as const;
  // A tab's query is one saved run of its first rows. Sort, filters, spam,
  // grouping, page and page size are all applied to it here, free, so none
  // of them is in the query key or the request.
  const pageInputBase = { projectId, target, scope };
  const toPage = <R, T extends { rows: R[] }>(saved: T, shown: T) => ({
    ...sliceBacklinksPage(shown, page, pageSize),
    /** Rows the run saved, before sort and filters. */
    savedCount: saved.rows.length,
  });
  // Keep the current table on screen while paging, sorting or filtering the
  // same target. A new target shows the loading state instead. Each tab has
  // its own query, so switching tabs never shows another tab's rows.
  const keepSameTarget = <T>(
    previous: T | undefined,
    previousQuery: { queryKey: QueryKey } | undefined,
  ) =>
    baseQueryKeyParts.every(
      (part, index) => previousQuery?.queryKey[index + 1] === part,
    )
      ? previous
      : undefined;

  const overviewQuery = useQuery({
    queryKey: ["backlinksOverview", ...baseQueryKeyParts],
    enabled: targetReady,
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    queryFn: (ctx) =>
      getBacklinksOverview({
        headers: paidHeaders(ctx),
        data: { projectId, target, scope },
      }),
  });

  const rowsSort = toSort(
    sort,
    order,
    backlinksRowsSortFieldSchema.options,
    BACKLINKS_DEFAULT_SORT.backlinks,
  );
  const rowsFilters = useMemo(
    () => toBacklinksFiltersPayload(filters.backlinks.values),
    [filters.backlinks.values],
  );
  const rowsFilterError = backlinksFilterBudgetError(
    filters.backlinks.values,
    scope,
    hidesSpam(searchState.includeSpam),
  );
  const rowsQuery = useQuery({
    queryKey: ["backlinksRows", ...baseQueryKeyParts],
    enabled: targetReady && tab === "backlinks" && !rowsFilterError,
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    select: (saved: BacklinksRowsPageData) =>
      toPage(
        saved,
        deriveRows(saved, {
          sortField: rowsSort.field,
          sortOrder: rowsSort.order,
          filters: rowsFilters,
          mode: rowsMode,
          hideSpam: hidesSpam(searchState.includeSpam),
        }),
      ),
    // Over-budget filters never run the query, so no rows (and no export) may
    // stand in for them.
    placeholderData: rowsFilterError ? undefined : keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksRows({
        headers: paidHeaders(ctx),
        data: pageInputBase,
      }),
  });

  const domainsSort = toSort(
    sort,
    order,
    referringDomainsSortFieldSchema.options,
    BACKLINKS_DEFAULT_SORT.domains,
  );
  const domainsFilters = useMemo(
    () => toReferringDomainsFiltersPayload(filters.domains.values),
    [filters.domains.values],
  );
  const referringDomainsQuery = useQuery({
    queryKey: ["backlinksReferringDomains", ...baseQueryKeyParts],
    enabled: targetReady && tab === "domains",
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    select: (saved: BacklinksReferringDomainsData) =>
      toPage(
        saved,
        deriveReferringDomains(saved, {
          sortField: domainsSort.field,
          sortOrder: domainsSort.order,
          filters: domainsFilters,
        }),
      ),
    placeholderData: keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksReferringDomains({
        headers: paidHeaders(ctx),
        data: pageInputBase,
      }),
  });

  const pagesSort = toSort(
    sort,
    order,
    topPagesSortFieldSchema.options,
    BACKLINKS_DEFAULT_SORT.pages,
  );
  const pagesFilters = useMemo(
    () => toTopPagesFiltersPayload(filters.pages.values),
    [filters.pages.values],
  );
  const topPagesQuery = useQuery({
    queryKey: ["backlinksTopPages", ...baseQueryKeyParts],
    enabled: targetReady && tab === "pages",
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    select: (saved: BacklinksTopPagesData) =>
      toPage(
        saved,
        deriveTopPages(saved, {
          sortField: pagesSort.field,
          sortOrder: pagesSort.order,
          filters: pagesFilters,
        }),
      ),
    placeholderData: keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksTopPages({
        headers: paidHeaders(ctx),
        data: pageInputBase,
      }),
  });

  const overviewErrorMessage = getBacklinksErrorMessage(
    overviewQuery.error,
    "Could not load backlinks data.",
  );
  const activeTabQuery =
    tab === "backlinks"
      ? rowsQuery
      : tab === "domains"
        ? referringDomainsQuery
        : topPagesQuery;
  const activeTabFilterError = tab === "backlinks" ? rowsFilterError : null;
  const activeTabErrorMessage =
    activeTabFilterError ??
    getBacklinksErrorMessage(activeTabQuery.error, "Could not load this tab.");

  return {
    activeTabErrorMessage,
    activeTabFilterError,
    activeTabQuery,
    overviewErrorMessage,
    overviewQuery,
    referringDomainsQuery,
    rowsQuery,
    searchCardInitialValues,
    topPagesQuery,
  };
}

export type BacklinksPageData = ReturnType<typeof useBacklinksPageData>;

export function navigateToBacklinksSearch(
  navigate: BacklinksPageProps["navigate"],
  values: Pick<BacklinksSearchState, "target" | "scope">,
) {
  navigate({
    search: (prev) => ({
      ...prev,
      target: values.target,
      scope: toScopeSearchParam(values.target, values.scope),
      tab: undefined,
      page: undefined,
      sort: undefined,
      order: undefined,
    }),
    replace: true,
  });
}
