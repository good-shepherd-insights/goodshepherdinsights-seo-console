import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { dashboardAnalysisCards } from "@/db/schema";
import { analysisIdSchema, type AnalysisId } from "@/shared/analyses";

/** The analyses one person added to a project's dashboard, oldest first. */
async function list(userId: string, projectId: string) {
  const rows = await db
    .select({ analysisId: dashboardAnalysisCards.analysisId })
    .from(dashboardAnalysisCards)
    .where(
      and(
        eq(dashboardAnalysisCards.userId, userId),
        eq(dashboardAnalysisCards.projectId, projectId),
      ),
    )
    .orderBy(asc(dashboardAnalysisCards.createdAt));
  return rows.flatMap((row) => {
    const parsed = analysisIdSchema.safeParse(row.analysisId);
    return parsed.success ? [parsed.data] : [];
  });
}

async function add(userId: string, projectId: string, id: AnalysisId) {
  await db
    .insert(dashboardAnalysisCards)
    .values({
      userId,
      projectId,
      analysisId: id,
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing();
}

async function remove(userId: string, projectId: string, id: AnalysisId) {
  await db
    .delete(dashboardAnalysisCards)
    .where(
      and(
        eq(dashboardAnalysisCards.userId, userId),
        eq(dashboardAnalysisCards.projectId, projectId),
        eq(dashboardAnalysisCards.analysisId, id),
      ),
    );
}

export const DashboardAnalysisCardRepository = { list, add, remove };
