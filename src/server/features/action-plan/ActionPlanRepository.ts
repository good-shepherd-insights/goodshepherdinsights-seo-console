import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  actionPlanSteps,
  aiMatches,
  aiObservations,
  aiRuns,
  auditIssues,
  auditPages,
} from "@/db/schema";

async function listDone(projectId: string) {
  return db
    .select({
      stepKey: actionPlanSteps.stepKey,
      doneAt: actionPlanSteps.doneAt,
    })
    .from(actionPlanSteps)
    .where(eq(actionPlanSteps.projectId, projectId));
}

async function setDone(projectId: string, stepKey: string, done: boolean) {
  if (!done) {
    await db
      .delete(actionPlanSteps)
      .where(
        and(
          eq(actionPlanSteps.projectId, projectId),
          eq(actionPlanSteps.stepKey, stepKey),
        ),
      );
    return;
  }
  await db
    .insert(actionPlanSteps)
    .values({ projectId, stepKey, doneAt: new Date().toISOString() })
    .onConflictDoNothing();
}

/** One audit's issues of the given types, with the page each was found on. */
async function listAuditIssues(auditId: string, issueTypes: string[]) {
  return db
    .select({
      issueType: auditIssues.issueType,
      pageUrl: auditIssues.pageUrl,
      detailsJson: auditIssues.detailsJson,
    })
    .from(auditIssues)
    .where(
      and(
        eq(auditIssues.auditId, auditId),
        inArray(auditIssues.issueType, issueTypes),
      ),
    );
}

/** The parts of each crawled page the plan reads. */
async function listAuditPages(auditId: string) {
  return db
    .select({
      url: auditPages.url,
      statusCode: auditPages.statusCode,
      title: auditPages.title,
      wordCount: auditPages.wordCount,
      imagesMissingAlt: auditPages.imagesMissingAlt,
      isIndexable: auditPages.isIndexable,
    })
    .from(auditPages)
    .where(eq(auditPages.auditId, auditId));
}

/**
 * The project's latest finished AI visibility run: how many answers it
 * collected, how many named the project's own brand, and the other brands
 * the answers named most.
 */
async function getLatestAiRun(projectId: string) {
  const [run] = await db
    .select({ id: aiRuns.id, completedAt: aiRuns.completedAt })
    .from(aiRuns)
    .where(
      and(
        eq(aiRuns.projectId, projectId),
        inArray(aiRuns.status, ["completed", "partial"]),
      ),
    )
    .orderBy(desc(aiRuns.completedAt))
    .limit(1);
  if (!run) return null;
  const observations = await db
    .select({ id: aiObservations.id, promptId: aiObservations.promptId })
    .from(aiObservations)
    .where(
      and(
        eq(aiObservations.runId, run.id),
        eq(aiObservations.status, "completed"),
      ),
    );
  // A join, not a list of ids: D1 caps the bound parameters of one query.
  const matches = await db
    .select({
      observationId: aiMatches.observationId,
      name: aiMatches.name,
      own: aiMatches.own,
      mentioned: aiMatches.mentioned,
      cited: aiMatches.cited,
    })
    .from(aiMatches)
    .innerJoin(aiObservations, eq(aiObservations.id, aiMatches.observationId))
    .where(
      and(
        eq(aiObservations.runId, run.id),
        eq(aiObservations.status, "completed"),
      ),
    );
  return { ...run, observations, matches };
}

export const ActionPlanRepository = {
  listDone,
  setDone,
  listAuditIssues,
  listAuditPages,
  getLatestAiRun,
};
