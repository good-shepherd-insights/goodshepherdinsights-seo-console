/* eslint-disable max-lines -- the get-started steps stay colocated */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { QueryError } from "@/client/components/QueryState";
import { Spinner } from "@/client/components/Spinner";
import {
  TableBulkActionBar,
  TableBulkActionButton,
} from "@/client/components/table/TableBulkActionBar";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import type { SortDir, SortField } from "@/client/features/keywords/components";
import { useKeywordFiltering } from "@/client/features/keywords/hooks/useKeywordFiltering";
import { useKeywordResearchData } from "@/client/features/keywords/hooks/useKeywordResearchData";
import { EMPTY_FILTERS } from "@/client/features/keywords/keywordResearchTypes";
import { KeywordResearchTable } from "@/client/features/keywords/page/KeywordResearchTable";
import { getNextSortParams } from "@/client/features/keywords/state/keywordControllerActions";
import { useKeywordSaveMutation } from "@/client/features/keywords/state/keywordControllerInternals";
import { LocalTrackerDetail } from "@/client/features/local-seo/LocalTrackerDetail";
import { LocalTrackerDialog } from "@/client/features/local-seo/LocalTrackerDialog";
import { useProjectMarket } from "@/client/features/projects/useProjectMarket";
import { AddKeywordsPanel } from "@/client/features/rank-tracking/AddKeywordsPanel";
import { CheckConfirmModal } from "@/client/features/rank-tracking/CheckConfirmModal";
import { RankRunAlerts } from "@/client/features/rank-tracking/RankRunAlerts";
import { RankTrackingConfigModal } from "@/client/features/rank-tracking/RankTrackingConfigModal";
import { useRankCheckTrigger } from "@/client/features/rank-tracking/useRankCheckTrigger";
import { useRankRunPolling } from "@/client/features/rank-tracking/useRankRunPolling";
import { useSearchHistory } from "@/client/hooks/useSearchHistory";
import {
  getLocalTracker,
  listLocalTrackers,
} from "@/serverFunctions/local-seo";
import {
  estimateRankCheckCost,
  getRankTrackingConfigSummaries,
} from "@/serverFunctions/rank-tracking";
import { isLocalScanActive, LocalScanStatus } from "@/shared/local-seo";
import { isScheduledRankTrackingInterval } from "@/shared/rank-tracking";
import type { LocalSeoSearch } from "@/types/schemas/local-seo-search";

// Rows shown in place; the full list lives on Keyword research.
const TOP_ROWS = 10;

/** Refetches what the Get started step and its dashboard cards read. */
function useRefreshSetup(projectId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (...extra: string[]) => {
      for (const key of ["dashboardSetup", "dashboardToolRuns", ...extra])
        void queryClient.invalidateQueries({ queryKey: [key, projectId] });
    },
    [queryClient, projectId],
  );
}

export function InlineKeywordsStep({ projectId }: { projectId: string }) {
  const market = useProjectMarket(projectId);
  const refresh = useRefreshSetup(projectId);
  const [keyword, setKeyword] = useState("");
  const [sort, setSort] = useState<{ sort: SortField; order: SortDir }>({
    sort: "searchVolume",
    order: "desc",
  });
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());
  const { addSearch } = useSearchHistory(projectId);
  const research = useKeywordResearchData(
    {
      projectId,
      keywordInput: keyword,
      locationCode: market?.locationCode,
      displayedLocationCode: market?.locationCode ?? 0,
      locationName: undefined,
      resultLimit: 150,
      mode: "auto",
      clickstream: false,
      groupKeywords: false,
    },
    addSearch,
  );
  const { filteredRows } = useKeywordFiltering({
    rows: research.rows,
    searchedKeyword: research.searchedKeyword,
    groupKeywords: false,
    filters: EMPTY_FILTERS,
    sortField: sort.sort,
    sortDir: sort.order,
  });
  const rows = filteredRows.slice(0, TOP_ROWS);
  const save = useKeywordSaveMutation(projectId);
  const { dataUpdatedAt } = research.researchQuery;

  // A finished search is the step's Keyword research card.
  useEffect(() => {
    if (dataUpdatedAt) refresh();
  }, [dataUpdatedAt, refresh]);

  const selected = rows.filter((row) => selectedRows.has(row.keyword));
  const saveSelected = () =>
    save.mutate(
      {
        projectId,
        keywords: selected.map((row) => row.keyword),
        locationCode: market?.locationCode,
        metrics: selected.map((row) => ({
          keyword: row.keyword,
          searchVolume: row.searchVolume,
          cpc: row.cpc,
          competition: row.competition,
          keywordDifficulty: row.keywordDifficulty,
          intent: row.intent,
          monthlySearches: row.trend,
        })),
      },
      {
        onSuccess: () => {
          toast.success(`Saved ${selected.length} keywords`);
          setSelectedRows(new Set());
          refresh();
        },
      },
    );

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const entry = new FormData(event.currentTarget).get("keyword");
          const value = typeof entry === "string" ? entry.trim() : "";
          if (!value) return;
          setSelectedRows(new Set());
          setKeyword(value);
        }}
      >
        <Input
          name="keyword"
          aria-label="Keywords"
          placeholder="Enter a keyword"
          className="min-w-0 flex-[1_1_220px]"
        />
        <Button
          type="submit"
          disabled={!market}
          pending={research.researchQuery.isFetching}
        >
          Search
        </Button>
      </form>
      {research.isLoading ? <Spinner /> : null}
      {research.researchError ? (
        <QueryError
          error={research.researchMutationError}
          fallback="Research failed."
          onRetry={() => void research.retryResearch()}
          isRetrying={research.researchQuery.isFetching}
        />
      ) : null}
      {rows.length > 0 ? (
        <KeywordResearchTable
          filteredRows={rows}
          overviewKeyword={null}
          selectedRows={selectedRows}
          setSelectedRows={setSelectedRows}
          sortField={sort.sort}
          sortDir={sort.order}
          toggleSort={(field) =>
            setSort(getNextSortParams(sort.sort, sort.order, field))
          }
          isFiltered={false}
          resetFilters={() => {}}
          handleRowClick={(row) =>
            setSelectedRows((current) => {
              const next = new Set(current);
              if (!next.delete(row.keyword)) next.add(row.keyword);
              return next;
            })
          }
          serpLoadingKeyword={null}
          toolbar={null}
          footer={null}
        />
      ) : null}
      <TableBulkActionBar
        selectedCount={selected.length}
        onClear={() => setSelectedRows(new Set())}
        actions={
          <div className="flex items-center px-1.5">
            <TableBulkActionButton
              icon={
                save.isPending ? (
                  <Spinner size="sm" />
                ) : (
                  <Save className="size-3.5" />
                )
              }
              onClick={saveSelected}
            >
              Save<span className="hidden md:inline"> Keywords</span>
            </TableBulkActionButton>
          </div>
        }
      />
    </div>
  );
}

export function InlineRankTrackingStep({
  projectId,
}: {
  projectId: string;
  domain: string | null;
}) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const configs = useQuery({
    queryKey: ["rankTrackingConfigSummaries", projectId],
    queryFn: () => getRankTrackingConfigSummaries({ data: { projectId } }),
  });
  // The step waits on a tracker that has never finished a check.
  const unchecked = (configs.data ?? []).filter((c) => !c.lastCheckedAt);
  const config =
    unchecked.find((c) => c.id === createdId) ?? unchecked.at(0) ?? null;
  const invalidateConfigs = () => {
    for (const key of [
      "rankTrackingConfigs",
      "rankTrackingConfigSummaries",
      "rankTrackingLatestRun",
    ])
      void queryClient.invalidateQueries({ queryKey: [key, projectId] });
  };

  if (configs.isPending) return <Spinner />;
  if (configs.isError)
    return (
      <QueryError
        error={configs.error}
        fallback="Failed to load rank tracking."
        onRetry={() => void configs.refetch()}
        isRetrying={configs.isFetching}
      />
    );
  return (
    <>
      {config ? (
        <RankConfigSetup projectId={projectId} config={config} />
      ) : (
        <div>
          <Button onClick={() => setAdding(true)}>
            <Plus data-icon="inline-start" />
            Add Domain
          </Button>
        </div>
      )}
      {adding ? (
        <RankTrackingConfigModal
          projectId={projectId}
          existingConfig={null}
          onClose={() => setAdding(false)}
          onConfigCreated={invalidateConfigs}
          onSaved={(configId) => {
            setAdding(false);
            setCreatedId(configId);
            invalidateConfigs();
          }}
        />
      ) : null}
    </>
  );
}

type ConfigSummary = Awaited<
  ReturnType<typeof getRankTrackingConfigSummaries>
>[number];

function RankConfigSetup({
  projectId,
  config,
}: {
  projectId: string;
  config: ConfigSummary;
}) {
  const queryClient = useQueryClient();
  const refresh = useRefreshSetup(projectId);
  const [addingKeywords, setAddingKeywords] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const run = useRankRunPolling(projectId, config.id);
  const { data: costEstimate } = useQuery({
    queryKey: ["rankTrackingCostEstimate", projectId, config.id],
    queryFn: () =>
      estimateRankCheckCost({ data: { projectId, configId: config.id } }),
  });
  const isRunning =
    (run?.status === "pending" || run?.status === "running") && !run.maybeStale;
  const { startCheck, isBusy, isPending } = useRankCheckTrigger({
    configId: config.id,
    isRunning,
    projectId,
    onSuccess: () => setConfirming(false),
  });
  const finished = run?.status === "completed" || run?.status === "failed";

  // A finished first check sets lastCheckedAt, which makes the step ready.
  useEffect(() => {
    if (finished) refresh("rankTrackingConfigSummaries", "rankTrackingResults");
  }, [finished, run?.id, refresh]);

  const keywordCount = costEstimate?.keywordCount ?? config.keywordCount;
  return (
    <div className="flex flex-col gap-3">
      <RankRunAlerts run={run} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex-1 font-medium">{config.domain}</span>
        <Button
          variant="outline"
          disabled={isBusy}
          onClick={() => setAddingKeywords(true)}
        >
          <Plus data-icon="inline-start" />
          Add Keywords
        </Button>
        <Button
          disabled={keywordCount === 0 || isBusy}
          pending={isPending}
          onClick={() => setConfirming(true)}
        >
          {isBusy ? "Running..." : "Check rankings"}
        </Button>
      </div>
      {addingKeywords ? (
        <AddKeywordsPanel
          configId={config.id}
          projectId={projectId}
          onCancel={() => setAddingKeywords(false)}
          onSuccess={(result) => {
            setAddingKeywords(false);
            for (const key of [
              "rankTrackingCostEstimate",
              "rankTrackingConfigSummaries",
              "rankTrackingLatestRun",
            ])
              void queryClient.invalidateQueries({
                queryKey: [key, projectId],
              });
            toast.success(
              `${result.added} keyword${result.added !== 1 ? "s" : ""} added`,
            );
          }}
        />
      ) : null}
      {confirming ? (
        <CheckConfirmModal
          keywordCount={keywordCount}
          devices={config.devices}
          costUsd={costEstimate?.costUsd}
          isScheduled={isScheduledRankTrackingInterval(config.scheduleInterval)}
          isPending={isPending}
          onRunNow={() => startCheck({})}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </div>
  );
}

export function InlineLocalSeoStep({ projectId }: { projectId: string }) {
  const [adding, setAdding] = useState(false);
  const [createdId, setCreatedId] = useState<string>();
  const trackers = useQuery({
    queryKey: ["localSeo", projectId, "trackers"],
    queryFn: () => listLocalTrackers({ data: { projectId } }),
  });
  const trackerId = createdId ?? trackers.data?.at(0)?.id;

  if (trackers.isPending) return <Spinner />;
  if (trackers.isError)
    return (
      <QueryError
        error={trackers.error}
        fallback="Failed to load local tracking"
        onRetry={() => void trackers.refetch()}
        isRetrying={trackers.isFetching}
      />
    );
  // Local SEO reads the distance unit with a suspense query its route preloads.
  return (
    <Suspense fallback={<Spinner />}>
      {trackerId ? (
        <LocalTrackerSetup projectId={projectId} trackerId={trackerId} />
      ) : (
        <div>
          <Button onClick={() => setAdding(true)}>
            <Plus data-icon="inline-start" />
            Add Business
          </Button>
        </div>
      )}
      {adding ? (
        <LocalTrackerDialog
          projectId={projectId}
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            setCreatedId(id);
          }}
        />
      ) : null}
    </Suspense>
  );
}

function LocalTrackerSetup({
  projectId,
  trackerId,
}: {
  projectId: string;
  trackerId: string;
}) {
  const refresh = useRefreshSetup(projectId);
  const [search, setSearch] = useState<LocalSeoSearch>({});
  // Same cache entry LocalTrackerDetail polls while a check runs.
  const { data } = useQuery({
    queryKey: ["localSeo", projectId, "tracker", trackerId],
    queryFn: () => getLocalTracker({ data: { projectId, trackerId } }),
  });
  const checks = data?.checks ?? [];
  const active = checks.some((check) => isLocalScanActive(check.status));
  const done = checks.filter(
    (check) =>
      check.status === LocalScanStatus.Completed ||
      check.status === LocalScanStatus.Partial,
  ).length;

  // A finished check is what makes the step and its Local SEO card ready.
  useEffect(() => {
    if (!active && done > 0) refresh("dashboardLocalSeo");
  }, [active, done, refresh]);

  return (
    <LocalTrackerDetail
      projectId={projectId}
      trackerId={trackerId}
      search={search}
      onSearchChange={setSearch}
    />
  );
}
