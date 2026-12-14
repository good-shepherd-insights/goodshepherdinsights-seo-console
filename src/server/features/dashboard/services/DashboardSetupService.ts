import { ActivationRepository } from "@/server/features/activation/repositories/ActivationRepository";
import { DashboardSetupRepository } from "@/server/features/dashboard/repositories/DashboardSetupRepository";
import { DashboardService } from "@/server/features/dashboard/services/DashboardService";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { Ga4ConnectionRepository } from "@/server/features/ga4/repositories/Ga4ConnectionRepository";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { KeywordResearchRepository } from "@/server/features/keywords/repositories/KeywordResearchRepository";
import { LocalSeoRepository } from "@/server/features/local-seo/repositories/LocalSeoRepository";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import { LocalScanStatus } from "@/shared/local-seo";
import type { OverviewCardId } from "@/types/schemas/dashboard";

// A Local SEO check that finished with results, as the dashboard card shows.
async function hasLocalSeoResult(projectId: string) {
  const trackers = await LocalSeoRepository.listTrackers(projectId);
  const checks = await Promise.all(
    trackers.map((tracker) =>
      LocalSeoRepository.listChecks(projectId, tracker.id),
    ),
  );
  return checks
    .flat()
    .some(
      (check) =>
        check.completedAt !== null &&
        (check.status === LocalScanStatus.Completed ||
          check.status === LocalScanStatus.Partial),
    );
}

/**
 * The Get started page: where this person is, what they skipped, and which
 * Overview cards have something to show. A card is ready when its tool has a
 * stored result. Reads the database only: no tool runs and nothing is charged.
 */
async function getSetup(input: {
  userId: string;
  projectId: string;
  domain: string | null;
}) {
  const { userId, projectId, domain } = input;
  const [
    progress,
    onboardingCompleted,
    gsc,
    ga4,
    overview,
    runs,
    savedKeywords,
    rankConfigs,
    localSeo,
  ] = await Promise.all([
    DashboardSetupRepository.get(userId, projectId),
    ActivationRepository.isOnboardingCompleted(userId),
    GscConnectionRepository.getByProjectId(projectId),
    Ga4ConnectionRepository.getByProjectId(projectId),
    DashboardService.getOverview({ projectId, domain }),
    DashboardToolRunService.getLatestRuns(projectId, domain),
    KeywordResearchRepository.countSavedKeywords(projectId),
    RankTrackingRepository.getConfigsForProject(projectId),
    hasLocalSeoResult(projectId),
  ]);
  const ready: Record<OverviewCardId, boolean> = {
    gsc: gsc !== null,
    newQueries: gsc !== null,
    audit: overview.audit !== null,
    ga4: ga4 !== null,
    keywordResearch: runs.keywordResearch !== null,
    savedKeywords: savedKeywords > 0,
    rankTracking: rankConfigs.some((config) => config.lastCheckedAt !== null),
    localSeo,
    backlinks: runs.backlinks !== null,
    domainOverview: runs.domainOverview !== null,
    competitors: runs.competitors.some(
      (competitor) => !competitor.isProject && competitor.run !== null,
    ),
  };
  return { ...progress, onboardingCompleted, ready };
}

export type DashboardSetup = Awaited<ReturnType<typeof getSetup>>;

export const DashboardSetupService = {
  getSetup,
  saveProgress: DashboardSetupRepository.save,
};
