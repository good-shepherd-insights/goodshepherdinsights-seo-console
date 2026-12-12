import { useMemo } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseQueryResult,
} from "@tanstack/react-query";
import { isNotSaved, paidHeaders } from "@/client/components/SavedResult";
import type {
  BacklinksPageProps,
  BacklinksSearchState,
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

/**
 * A tab's rows to show: its own result, or, when this page or page size was
 * never bought (NOT_SAVED), the newest rows loaded for the same tab and
 * target, so the table stays while the page offers Run.
 */
function shownTabData<T>(
  queryClient: QueryClient,
  query: Pick<UseQueryResult<T>, "data" | "error">,
  tabKey: QueryKey,
): T | undefined {
  if (query.data !== undefined || !isNotSaved(query.error)) return query.data;
  let newest: { at: number; data: T } | undefined;
  for (const [key, data] of queryClient.getQueriesData<T>({
    queryKey: tabKey,
  })) {
    const at = queryClient.getQueryState(key)?.dataUpdatedAt ?? 0;
    if (data !== undefined && (!newest || at > newest.at))
      newest = { at, data };
  }
  return newest?.data;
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

  const queryClient = useQueryClient();
  const { target, scope, tab, page, pageSize, sort, order, view } = searchState;
  const rowsMode = view === "all" ? "as_is" : "one_per_domain";
  const targetReady = Boolean(target);
  const baseQueryKeyParts = [projectId, scope, target] as const;
  const pageInputBase = { projectId, target, scope, page, pageSize };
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
    queryKey: [
      "backlinksRows",
      ...baseQueryKeyParts,
      page,
      pageSize,
      rowsSort.field,
      rowsSort.order,
      rowsFilters,
      rowsMode,
      hidesSpam(searchState.includeSpam),
    ],
    enabled: targetReady && tab === "backlinks" && !rowsFilterError,
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    // Over-budget filters never run the query, so no rows (and no export) may
    // stand in for them.
    placeholderData: rowsFilterError ? undefined : keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksRows({
        headers: paidHeaders(ctx),
        data: {
          ...pageInputBase,
          sortField: rowsSort.field,
          sortOrder: rowsSort.order,
          filters: rowsFilters,
          mode: rowsMode,
          hideSpam: hidesSpam(searchState.includeSpam),
        },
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
    queryKey: [
      "backlinksReferringDomains",
      ...baseQueryKeyParts,
      page,
      pageSize,
      domainsSort.field,
      domainsSort.order,
      domainsFilters,
    ],
    enabled: targetReady && tab === "domains",
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    placeholderData: keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksReferringDomains({
        headers: paidHeaders(ctx),
        data: {
          ...pageInputBase,
          sortField: domainsSort.field,
          sortOrder: domainsSort.order,
          filters: domainsFilters,
        },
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
    queryKey: [
      "backlinksTopPages",
      ...baseQueryKeyParts,
      page,
      pageSize,
      pagesSort.field,
      pagesSort.order,
      pagesFilters,
    ],
    enabled: targetReady && tab === "pages",
    staleTime: BACKLINKS_QUERY_STALE_TIME_MS,
    ...BILLED_QUERY,
    placeholderData: keepSameTarget,
    queryFn: (ctx) =>
      getBacklinksTopPages({
        headers: paidHeaders(ctx),
        data: {
          ...pageInputBase,
          sortField: pagesSort.field,
          sortOrder: pagesSort.order,
          filters: pagesFilters,
        },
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
  const rowsData = shownTabData(queryClient, rowsQuery, [
    "backlinksRows",
    ...baseQueryKeyParts,
  ]);
  const referringDomainsData = shownTabData(
    queryClient,
    referringDomainsQuery,
    ["backlinksReferringDomains", ...baseQueryKeyParts],
  );
  const topPagesData = shownTabData(queryClient, topPagesQuery, [
    "backlinksTopPages",
    ...baseQueryKeyParts,
  ]);
  const activeTabData =
    tab === "backlinks"
      ? rowsData
      : tab === "domains"
        ? referringDomainsData
        : topPagesData;
  const activeTabFilterError = tab === "backlinks" ? rowsFilterError : null;
  const activeTabErrorMessage =
    activeTabFilterError ??
    getBacklinksErrorMessage(activeTabQuery.error, "Could not load this tab.");

  return {
    activeTabData,
    activeTabErrorMessage,
    activeTabFilterError,
    activeTabQuery,
    overviewErrorMessage,
    overviewQuery,
    referringDomainsData,
    referringDomainsQuery,
    rowsData,
    rowsQuery,
    searchCardInitialValues,
    topPagesData,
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
