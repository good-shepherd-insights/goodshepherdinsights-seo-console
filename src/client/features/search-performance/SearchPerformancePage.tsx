/* eslint-disable max-lines, max-lines-per-function -- page-only orchestration stays colocated, as in DomainOverviewPage */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ArrowLeftRight, Users } from "lucide-react";
import { toast } from "sonner";
import { QueryError } from "@/client/components/QueryState";
import { ExportMenu } from "@/client/components/ExportMenu";
import { PageHeader } from "@/client/components/PageHeader";
import { refreshHeaders, SavedStamp } from "@/client/components/SavedResult";
import { Button } from "@/client/components/ui/button";
import {
  DataTableFilterToggle,
  DataTableTabs,
} from "@/client/components/table/DataTableToolbar";
import { TabsTrigger } from "@/client/components/ui/tabs";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { SitemapsSection } from "@/client/features/search-performance/SitemapsSection";
import { SearchPerformanceDetailSheet } from "@/client/features/search-performance/SearchPerformanceDetailSheet";
import { DimensionSection } from "@/client/features/search-performance/SearchPerformanceDimensionSection";
import { SearchPerformanceOverview } from "@/client/features/search-performance/SearchPerformanceOverview";
import { DATE_RANGE_LABELS } from "@/client/features/search-performance/SearchPerformanceSelects";
import { SearchPerformanceLoadingState } from "@/client/features/search-performance/SearchPerformanceLoadingState";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import {
  tableQueryOptions,
  type DetailSelection,
  type FilterInput,
} from "@/client/features/search-performance/searchPerformanceQueries";
import { SearchPerformanceFilterBar } from "@/client/features/search-performance/SearchPerformanceFilters";
import {
  SearchPerformanceTextFilters,
  textFilterSearch,
  type TextFilters,
} from "@/client/features/search-performance/SearchPerformanceTextFilters";
import {
  exportDimensionRows,
  exportStriking,
  StrikingDistanceTable,
  type ExportTarget,
} from "@/client/features/search-performance/SearchPerformanceParts";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  exportSearchPerformanceTable,
  getSearchPerformanceReport,
} from "@/serverFunctions/searchPerformance";
import {
  effectiveSearchScope,
  SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
  searchSupportsDevice,
  searchSupportsPosition,
  searchSupportsQueries,
  type SearchPerformanceScope,
  SEARCH_PERFORMANCE_TABS,
  type SearchPerformanceSearch,
  type SearchPerformanceTab,
  type SearchPerformanceTableDimension,
} from "@/types/schemas/search-performance";

function tabDimension(
  tab: SearchPerformanceTab,
): SearchPerformanceTableDimension {
  return tab === "pages" ? "page" : "query";
}

function buildFilterInput({
  type = "web",
  scope,
  range = "last_28_days",
  device,
  country,
  brand,
}: Pick<
  SearchPerformanceSearch,
  "type" | "range" | "device" | "country" | "brand"
> & { scope: SearchPerformanceScope }): FilterInput {
  return {
    searchType: type,
    searchScope: scope,
    dateRange: range,
    ...(device ? { device } : {}),
    ...(country ? { country } : {}),
    ...(brand ? { brand } : {}),
  };
}

export function SearchPerformancePage({
  projectId,
  search,
  engineSwitch,
  onSearchChange,
}: {
  projectId: string;
  search: SearchPerformanceSearch;
  /** The Google / Bing / Both switch. */
  engineSwitch: ReactNode;
  onSearchChange: (update: Partial<SearchPerformanceSearch>) => void;
}) {
  const queryClient = useQueryClient();
  const { type, range, country } = search;
  const scope = effectiveSearchScope(type ?? "web", search.scope);
  // Only overall web search reports queries; AI search, Discover and Google
  // News report no position either.
  const hasQueries = searchSupportsQueries(type ?? "web", scope);
  const showPosition = searchSupportsPosition(type ?? "web", scope);
  // Google rejects a device filter on Discover, so ignore one left in the URL.
  const device = searchSupportsDevice(type ?? "web")
    ? search.device
    : undefined;
  // Only overall web queries are split, and never under a query filter.
  const brand = hasQueries && !search.queryText ? search.brand : undefined;
  const textFilters = useMemo<TextFilters>(
    () => ({
      pageFilter: search.pageText
        ? {
            operator: search.pageMatch ?? "contains",
            expression: search.pageText,
          }
        : undefined,
      queryFilter:
        search.queryText && hasQueries
          ? {
              operator: search.queryMatch ?? "contains",
              expression: search.queryText,
            }
          : undefined,
    }),
    [
      search.pageText,
      search.pageMatch,
      search.queryText,
      search.queryMatch,
      hasQueries,
    ],
  );
  const [showFilters, setShowFilters] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  // The query or page whose details are open beside the table.
  const [selection, setSelection] = useState<DetailSelection | null>(null);
  // Views without queries can't load a query's details.
  useEffect(() => {
    if (!hasQueries && selection?.dimension === "query") setSelection(null);
  }, [hasQueries, selection]);
  const textFilterCount =
    Number(Boolean(textFilters.pageFilter)) +
    Number(Boolean(textFilters.queryFilter));
  const activeFilterCount =
    textFilterCount +
    Number((type ?? "web") !== "web") +
    Number(Boolean(country)) +
    Number(Boolean(device)) +
    Number(Boolean(brand));
  const tab = hasQueries ? (search.tab ?? "striking") : "pages";
  const tableSam = useAnalyzeWithSam(
    `${tab === "striking" ? "Striking distance" : tab} table`,
  );
  const page = search.page ?? 1;
  const pageSize = search.size ?? SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE;

  const filterInput = {
    ...buildFilterInput({ type, scope, range, device, country, brand }),
    ...textFilters,
  };

  const reportQuery = useQuery({
    queryKey: ["searchPerformance", projectId, filterInput],
    queryFn: (ctx) =>
      getSearchPerformanceReport({
        headers: refreshHeaders(ctx),
        data: { projectId, ...filterInput },
      }),
    placeholderData: keepPreviousData,
  });
  const report = reportQuery.data;

  const isTableTab = tab === "queries" || tab === "pages";
  const dimension = tabDimension(tab);
  const tableQuery = useQuery({
    ...tableQueryOptions(projectId, dimension, page, pageSize, filterInput),
    enabled: report?.connected === true && isTableTab,
    // Hold the current rows while paging or filtering, but not across a tab
    // or project change: Query rows must not render under the Pages header.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === projectId &&
      previousQuery.queryKey[2] === dimension
        ? previous
        : undefined,
  });

  // Warm the Queries tab (first page) as soon as the report connects so the tab
  // opens instantly instead of showing a spinner. Free first-party GSC data.
  useEffect(() => {
    if (report?.connected !== true || !hasQueries) return;
    void queryClient.prefetchQuery(
      tableQueryOptions(
        projectId,
        "query",
        1,
        SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
        {
          ...buildFilterInput({ type, scope, range, device, country, brand }),
          ...textFilters,
        },
      ),
    );
  }, [
    report?.connected,
    hasQueries,
    projectId,
    type,
    scope,
    range,
    device,
    country,
    brand,
    textFilters,
    queryClient,
  ]);

  const handleExport = async (target: ExportTarget) => {
    if (!report?.connected || reportQuery.isPlaceholderData || isExporting)
      return;
    setIsExporting(true);
    try {
      if (tab === "striking") {
        await exportStriking(report, target);
        return;
      }
      const data = await exportSearchPerformanceTable({
        data: { projectId, dimension, ...filterInput },
      });
      await exportDimensionRows(
        dimension,
        data.rows,
        report.range,
        target,
        showPosition,
      );
    } catch (error) {
      toast.error(getStandardErrorMessage(error, "Export failed"));
    } finally {
      setIsExporting(false);
    }
  };

  const resetFilters = () =>
    onSearchChange({
      page: undefined,
      tab: hasQueries ? search.tab : undefined,
      type: undefined,
      scope: undefined,
      pageText: undefined,
      pageMatch: undefined,
      queryText: undefined,
      queryMatch: undefined,
      country: undefined,
      device: undefined,
      brand: undefined,
    });

  const reportError = (
    <QueryError
      error={reportQuery.error}
      fallback="Failed to load Search Console data"
      onRetry={() => void reportQuery.refetch()}
      isRetrying={reportQuery.isFetching}
    />
  );

  const filterBar = (defaultOpen: boolean) => (
    <SearchPerformanceFilterBar
      search={search}
      report={report?.connected ? report : undefined}
      isFetching={reportQuery.isFetching}
      defaultOpen={defaultOpen}
      onSearchChange={onSearchChange}
    />
  );
  const filtersPanel = (
    <SearchPerformanceTextFilters
      // Remount on URL changes (back/forward) so the draft matches.
      key={JSON.stringify(textFilters)}
      value={textFilters}
      showQuery={hasQueries}
      activeFilterCount={textFilterCount}
      onApply={(filters) => onSearchChange(textFilterSearch(filters))}
      onReset={() => onSearchChange(textFilterSearch({}))}
    />
  );

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          title="Search Performance"
          description="See your site's clicks, impressions, CTR, and position from Google Search Console."
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={
                  <Link
                    to="/p/$projectId/search-performance/visitors"
                    params={{ projectId }}
                  />
                }
              >
                <Users data-icon="inline-start" />
                Visitors
              </Button>
              {report?.connected ? (
                <>
                  <SavedStamp
                    savedAt={report.savedAt}
                    queryKeys={[
                      ["searchPerformance", projectId],
                      ["searchPerformanceTable", projectId],
                      ["searchPerformanceChanges", projectId],
                      ["searchPerformanceDetail", projectId],
                    ]}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    render={
                      <Link
                        to="/p/$projectId/settings/integrations"
                        params={{ projectId }}
                      />
                    }
                  >
                    <ArrowLeftRight data-icon="inline-start" />
                    Change property
                  </Button>
                </>
              ) : null}
            </>
          }
        />
        {engineSwitch}

        {reportQuery.isPending ? (
          <SearchPerformanceLoadingState />
        ) : !report ? (
          <>
            {filterBar(true)}
            {filtersPanel}
            {reportError}
          </>
        ) : !report.connected ? (
          <div className="max-w-2xl">
            <GoogleConnectionCard
              provider="gsc"
              projectId={projectId}
              prominent
            />
          </div>
        ) : (
          <>
            {filterBar(false)}
            {reportQuery.isError ? reportError : null}
            <SearchPerformanceOverview
              projectId={projectId}
              report={report}
              filterInput={filterInput}
              hasQueries={hasQueries}
              showPosition={showPosition}
              isPlaceholderData={reportQuery.isPlaceholderData}
              onSelect={setSelection}
            />
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <DataTableTabs
                value={tab}
                onValueChange={(value) => {
                  const nextTab = SEARCH_PERFORMANCE_TABS.find(
                    (item) => item === value,
                  );
                  if (nextTab)
                    onSearchChange({ tab: nextTab, page: undefined });
                }}
                actions={
                  <ExportMenu
                    actions={["sheets", "csv"]}
                    onExport={(target) => void handleExport(target)}
                    busy={isExporting}
                    disabled={reportQuery.isPlaceholderData}
                  />
                }
              >
                {hasQueries ? (
                  <>
                    <TabsTrigger value="striking">
                      {reportQuery.isPlaceholderData
                        ? "Striking distance"
                        : `Striking distance (${report.strikingDistance.length})`}
                    </TabsTrigger>
                    <TabsTrigger value="queries">Queries</TabsTrigger>
                  </>
                ) : null}
                <TabsTrigger value="pages">Pages</TabsTrigger>
              </DataTableTabs>
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
                <DataTableFilterToggle
                  open={showFilters}
                  activeCount={textFilterCount}
                  onToggle={() => setShowFilters((current) => !current)}
                />
                <span className="ml-auto">{tableSam.button}</span>
                {tableSam.insight}
              </div>

              {showFilters ? filtersPanel : null}
              {reportQuery.isPlaceholderData ? (
                <div className="p-8 text-sm" role="status">
                  Loading matching results…
                </div>
              ) : tab === "striking" ? (
                <StrikingDistanceTable
                  projectId={projectId}
                  rows={report.strikingDistance}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={(nextPage) =>
                    onSearchChange({ page: nextPage })
                  }
                  onPageSizeChange={(size) =>
                    onSearchChange({ page: undefined, size })
                  }
                  isFiltered={activeFilterCount > 0}
                  onClearFilters={resetFilters}
                />
              ) : (
                <DimensionSection
                  projectId={projectId}
                  tableQuery={tableQuery}
                  keyLabel={tab === "queries" ? "Query" : "Page"}
                  showPosition={showPosition}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={(nextPage) =>
                    onSearchChange({ page: nextPage })
                  }
                  onPageSizeChange={(size) =>
                    onSearchChange({ page: undefined, size })
                  }
                  isFiltered={activeFilterCount > 0}
                  onClearFilters={resetFilters}
                  selectedKey={
                    selection?.dimension === dimension ? selection.key : null
                  }
                  onSelect={(key) => setSelection({ dimension, key })}
                />
              )}
            </div>
            <SitemapsSection projectId={projectId} />
            <SearchPerformanceDetailSheet
              projectId={projectId}
              selection={selection}
              filterInput={filterInput}
              hasQueries={hasQueries}
              showPosition={showPosition}
              periodLabel={DATE_RANGE_LABELS[range ?? "last_28_days"]}
              onClose={() => setSelection(null)}
            />
          </>
        )}
      </div>
    </div>
  );
}
