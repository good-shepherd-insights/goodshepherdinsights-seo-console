import { pageHead } from "@/client/lib/pageHead";
import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getRankTrackingConfigs } from "@/serverFunctions/rank-tracking";
import { RankTrackingDomainDetail } from "@/client/features/rank-tracking/RankTrackingDomainDetail";
import { SkeletonCard } from "@/client/components/SkeletonPresets";
import { QueryError } from "@/client/components/QueryState";
import { EmptyState } from "@/client/components/EmptyState";
import { Button } from "@/client/components/ui/button";
import { RankTrackingConfigModal } from "@/client/features/rank-tracking/RankTrackingConfigModal";
import { rankTrackingDetailSearchSchema } from "@/types/schemas/rank-tracking-search";

export const Route = createFileRoute(
  "/_app/p/$projectId/rank-tracking/$configId",
)({
  head: () =>
    pageHead(
      "Rank tracker",
      "Google positions for one domain's tracked keywords, and how they moved.",
    ),
  validateSearch: rankTrackingDetailSearchSchema,
  component: RankTrackingConfigRoute,
});

function RankTrackingConfigRoute() {
  const { projectId, configId } = Route.useParams();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const queryClient = useQueryClient();
  const [settingsKeywords, setSettingsKeywords] = useState<number | null>(null);
  const [addLocationKeywords, setAddLocationKeywords] = useState<number | null>(
    null,
  );

  const configsQuery = useQuery({
    queryKey: ["rankTrackingConfigs", projectId],
    queryFn: () => getRankTrackingConfigs({ data: { projectId } }),
  });

  const config = configsQuery.data?.find((c) => c.id === configId) ?? null;

  const invalidateConfigs = () => {
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigs", projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigSummaries", projectId],
    });
  };

  const handleBack = () => {
    void navigate({
      to: "/p/$projectId/rank-tracking",
      params: { projectId },
    });
  };

  // The layout already draws the page header; this fills the detail's table.
  if (configsQuery.isPending) {
    return <SkeletonCard />;
  }

  if (!configsQuery.data) {
    return (
      <QueryError
        error={configsQuery.error}
        fallback="Failed to load domain configuration"
        onRetry={() => void configsQuery.refetch()}
        isRetrying={configsQuery.isFetching}
      />
    );
  }

  if (!config) {
    return (
      <EmptyState
        kind="no-data"
        title="Domain configuration not found"
        description="This domain was archived or does not exist in this project."
        action={
          <Button variant="outline" size="sm" onClick={handleBack}>
            Back to domains
          </Button>
        }
      />
    );
  }

  return (
    <>
      <RankTrackingDomainDetail
        key={config.id}
        config={config}
        projectId={projectId}
        search={search}
        onSearchChange={(update) => {
          void navigate({
            from: Route.fullPath,
            search: (prev) => ({ ...prev, ...update }),
            replace: true,
          });
        }}
        activeConfigs={configsQuery.data.filter((other) => other.isActive)}
        onEdit={(keywordCount) => setSettingsKeywords(keywordCount)}
        onAddLocation={(keywordCount) => setAddLocationKeywords(keywordCount)}
      />
      {settingsKeywords !== null ? (
        <RankTrackingConfigModal
          projectId={projectId}
          existingConfig={config}
          onClose={() => setSettingsKeywords(null)}
          onAddLocation={() => {
            const count = settingsKeywords;
            setSettingsKeywords(null);
            setAddLocationKeywords(count);
          }}
          onSaved={() => {
            setSettingsKeywords(null);
            invalidateConfigs();
          }}
        />
      ) : null}
      {addLocationKeywords !== null ? (
        <RankTrackingConfigModal
          projectId={projectId}
          addLocationFrom={{ config, keywordCount: addLocationKeywords }}
          onClose={() => setAddLocationKeywords(null)}
          onConfigCreated={invalidateConfigs}
          onSaved={(createdConfigId) => {
            setAddLocationKeywords(null);
            invalidateConfigs();
            if (createdConfigId) {
              for (const key of [
                "rankTrackingResults",
                "rankTrackingCostEstimate",
                "rankTrackingLatestRun",
              ]) {
                void queryClient.invalidateQueries({
                  queryKey: [key, projectId, createdConfigId],
                });
              }
              void navigate({
                to: "/p/$projectId/rank-tracking/$configId",
                params: { projectId, configId: createdConfigId },
              });
            }
          }}
        />
      ) : null}
    </>
  );
}
