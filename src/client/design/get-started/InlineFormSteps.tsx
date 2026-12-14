/* eslint-disable max-lines -- the get-started steps stay colocated */
import { Suspense, useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { QueryError } from "@/client/components/QueryState";
import { Spinner } from "@/client/components/Spinner";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { useKeywordSaveMutation } from "@/client/features/keywords/state/keywordControllerInternals";
import { LocalTrackerDetail } from "@/client/features/local-seo/LocalTrackerDetail";
import { LocalTrackerDialog } from "@/client/features/local-seo/LocalTrackerDialog";
import {
  SuggestionChips,
  useKeywordSuggestions,
} from "@/client/features/projects/contextSuggestions";
import { AddKeywordsPanel } from "@/client/features/rank-tracking/AddKeywordsPanel";
import { CheckConfirmModal } from "@/client/features/rank-tracking/CheckConfirmModal";
import { RankRunAlerts } from "@/client/features/rank-tracking/RankRunAlerts";
import { RankTrackingConfigModal } from "@/client/features/rank-tracking/RankTrackingConfigModal";
import { useRankCheckTrigger } from "@/client/features/rank-tracking/useRankCheckTrigger";
import { useRankRunPolling } from "@/client/features/rank-tracking/useRankRunPolling";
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

/** Saves one keyword, picked from the project's context or typed. Free. */
export function InlineKeywordsStep({ projectId }: { projectId: string }) {
  const refresh = useRefreshSetup(projectId);
  const keywords = useKeywordSuggestions(projectId);
  const [keyword, setKeyword] = useState("");
  // Also refetches ["savedKeywords", projectId].
  const save = useKeywordSaveMutation(projectId);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const value = keyword.trim();
        if (!value) return;
        save.mutate(
          { projectId, keywords: [value] },
          {
            onSuccess: () => {
              toast.success(`Saved ${value}`);
              setKeyword("");
              refresh();
            },
          },
        );
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Input
          aria-label="Keyword"
          placeholder="Enter a keyword"
          className="min-w-0 flex-[1_1_220px]"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <Button
          type="submit"
          disabled={!keyword.trim()}
          pending={save.isPending}
        >
          Save
        </Button>
      </div>
      <SuggestionChips items={keywords} onPick={setKeyword} />
    </form>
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
          costCredits={costEstimate?.costCredits}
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
