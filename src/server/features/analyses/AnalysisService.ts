import { DashboardAnalysisCardRepository } from "@/server/features/dashboard/repositories/DashboardAnalysisCardRepository";
import { lastSavedDays } from "@/server/features/analyses/analysisData";
import {
  clicksVsVisits,
  competingPages,
  losingPages,
} from "@/server/features/analyses/contentAnalyses";
import { lostSearches } from "@/server/features/analyses/lostSearches";
import {
  suddenChanges,
  trafficDrop,
  weekly,
} from "@/server/features/analyses/trafficAnalyses";
import { type AnalysisId, type AnalysisResult } from "@/shared/analyses";

// Ready-made analyses: computed on request from the project's saved Google
// history, never from a new Google read. Callers have authorized projectId.

const RUN: Record<
  AnalysisId,
  (
    projectId: string,
    saved: { gsc: string | null; ga4: string | null },
  ) => Promise<AnalysisResult>
> = {
  traffic_drop: trafficDrop,
  weekly,
  losing_pages: losingPages,
  competing_pages: competingPages,
  sudden_changes: suddenChanges,
  lost_searches: lostSearches,
  clicks_vs_visits: clicksVsVisits,
};

async function run(projectId: string, id: AnalysisId) {
  return RUN[id](projectId, await lastSavedDays(projectId));
}

export const AnalysisService = {
  run,
  listCards: DashboardAnalysisCardRepository.list,
  addCard: DashboardAnalysisCardRepository.add,
  removeCard: DashboardAnalysisCardRepository.remove,
};
