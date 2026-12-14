import { ActionPlanPdf } from "@/client/features/action-plan/ActionPlanPdf";
import { ActionPlanService } from "@/server/features/action-plan/ActionPlanService";
import {
  renderDocumentHtml,
  saveDocumentReport,
} from "@/server/features/reports/documentReport";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import { buildCacheKey } from "@/server/lib/r2-cache";
import type { ActionPlan } from "@/shared/action-plan";
import type { ReportMetadata } from "@/types/schemas/reports";

// The Action plan's public link is a report: the plan is stored as one report
// document, so it shares through the Reports Share dialog, /s/<token>, its
// noindex and its revoke. The document is the plan's PDF content in one
// column, rewritten whenever a newer plan is saved, so the link always shows
// the latest plan. Reading it is a stored-document read: nothing is billed.

const ACTION_PLAN_REPORT_TITLE = "Action plan";
const ACTION_PLAN_SKILL = "action-plan";

type SavedPlan = ActionPlan & { savedAt: string };

/**
 * Writes the plan into its report. With `create` false it only refreshes a
 * report that already exists and is older than the plan, so a plan nobody
 * shared never becomes a report.
 */
export function syncActionPlanReport(input: {
  projectId: string;
  organizationId: string;
  userId: string;
  plan: SavedPlan;
  create: boolean;
}): Promise<ReportMetadata | null> {
  const { plan } = input;
  return saveDocumentReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    userId: input.userId,
    title: ACTION_PLAN_REPORT_TITLE,
    skill: ACTION_PLAN_SKILL,
    summary: [plan.business.name, plan.summary].filter(Boolean).join(". "),
    html: () =>
      renderDocumentHtml({
        title: `Action plan · ${plan.business.name}`,
        flat: true,
        children: <ActionPlanPdf plan={plan} flat />,
      }),
    updatedAt: plan.savedAt,
    create: input.create,
  });
}

/**
 * Builds the plan again and saves it where the plan page reads it, as Update
 * plan does: the same kind and request key savedResult uses for
 * getActionPlan. Reads stored data and Search Console only: nothing is billed.
 */
export async function saveNewActionPlan(input: {
  project: Parameters<typeof ActionPlanService.buildPlan>[0];
  organizationId: string;
}): Promise<SavedPlan> {
  const plan = await ActionPlanService.buildPlan(input.project);
  const savedAt = new Date().toISOString();
  await SavedResultRepository.save({
    projectId: input.project.id,
    kind: "action_plan",
    target: input.project.domain ?? "",
    requestKey: await buildCacheKey("saved:action_plan", {
      organizationId: input.organizationId,
    }),
    payload: plan,
    fetchedAt: savedAt,
    market: {
      locationCode: null,
      locationName: null,
      languageCode: null,
      reportedLocationCode: null,
      reportedLocationName: null,
    },
  });
  return { ...plan, savedAt };
}
