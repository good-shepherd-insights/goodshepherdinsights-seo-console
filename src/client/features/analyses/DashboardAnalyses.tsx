import { useQuery } from "@tanstack/react-query";
import { AnalysisCard } from "@/client/features/analyses/AnalysisCard";
import { gscPropertyLabel } from "@/client/features/dashboard/cardParts";
import { listDashboardAnalyses } from "@/serverFunctions/analyses";

export const dashboardAnalysesQueryKey = (projectId: string) => [
  "dashboardAnalyses",
  projectId,
];

/** The ready-made analyses this person added, after the fixed cards. */
export function DashboardAnalyses({
  projectId,
  gscSiteUrl,
}: {
  projectId: string;
  gscSiteUrl: string | null;
}) {
  const query = useQuery({
    queryKey: dashboardAnalysesQueryKey(projectId),
    queryFn: () => listDashboardAnalyses({ data: { projectId } }),
  });
  if (!query.data?.length) return null;
  return (
    <div className="flex flex-col gap-4">
      {query.data.map((analysisId) => (
        <AnalysisCard
          key={analysisId}
          projectId={projectId}
          analysisId={analysisId}
          siteLabel={gscSiteUrl ? gscPropertyLabel(gscSiteUrl) : null}
        />
      ))}
    </div>
  );
}
