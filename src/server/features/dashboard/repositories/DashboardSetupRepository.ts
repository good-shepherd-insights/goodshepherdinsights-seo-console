import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { dashboardSetupProgress, dashboardStepDismissals } from "@/db/schema";
import {
  dashboardSetupStepIdSchema,
  type DashboardSetupStepId,
} from "@/types/schemas/dashboard";

const isStepId = (value: string): value is DashboardSetupStepId =>
  dashboardSetupStepIdSchema.safeParse(value).success;

/** This person's place in the project's Get started page, and what they skipped. */
async function get(userId: string, projectId: string) {
  const [progress, skips] = await Promise.all([
    db
      .select({ currentStep: dashboardSetupProgress.currentStep })
      .from(dashboardSetupProgress)
      .where(
        and(
          eq(dashboardSetupProgress.userId, userId),
          eq(dashboardSetupProgress.projectId, projectId),
        ),
      )
      .limit(1),
    // Skips are kept per person and project, in the same table as the
    // dashboard's other step dismissals. Only Get started step ids count.
    db
      .select({ step: dashboardStepDismissals.step })
      .from(dashboardStepDismissals)
      .where(
        and(
          eq(dashboardStepDismissals.userId, userId),
          eq(dashboardStepDismissals.projectId, projectId),
        ),
      ),
  ]);
  const current = progress[0]?.currentStep;
  return {
    currentStep: current && isStepId(current) ? current : null,
    skipped: skips.map((row) => row.step).filter(isStepId),
  };
}

async function save(input: {
  userId: string;
  projectId: string;
  step: DashboardSetupStepId;
  skipped?: DashboardSetupStepId;
}) {
  const { userId, projectId, step, skipped } = input;
  const now = new Date().toISOString();
  await db
    .insert(dashboardSetupProgress)
    .values({ userId, projectId, currentStep: step, updatedAt: now })
    .onConflictDoUpdate({
      target: [dashboardSetupProgress.userId, dashboardSetupProgress.projectId],
      set: { currentStep: step, updatedAt: now },
    });
  if (skipped) {
    await db
      .insert(dashboardStepDismissals)
      .values({ userId, projectId, step: skipped })
      .onConflictDoNothing();
  }
}

export const DashboardSetupRepository = { get, save };
