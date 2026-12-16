import type { WorkflowStep } from "cloudflare:workers";
import {
  failUnfinishedLighthouseChecks,
  listLoadedPages,
  setLighthouseProgress,
} from "@/server/features/audit/repositories/lighthousePagesQueries";
import { describeError } from "@/server/lib/errors";
import { runLighthouseChecks } from "@/server/workflows/lighthouseChecks";
import { pgStep } from "@/server/workflows/pgStep";
import { DB_STEP } from "@/server/workflows/auditStepConfigs";

/** A finished audit's extra Lighthouse run, on pages a person chose. */
export type LighthousePagesParams = {
  kind: "lighthouse-pages";
  auditId: string;
  projectId: string;
  pageIds: string[];
  /** The audit's counters when the run was claimed; this run adds to them. */
  base: { completed: number; failed: number };
};

export async function runLighthousePages(
  step: WorkflowStep,
  params: LighthousePagesParams,
) {
  const { auditId, projectId, pageIds, base } = params;
  try {
    const work = await pgStep(step, "load-chosen-pages", DB_STEP, async () => {
      const chosen = new Set(pageIds);
      const pages = await listLoadedPages(auditId);
      return pages
        .filter((page) => chosen.has(page.id))
        .map((page) => ({ url: page.url, pageId: page.id }));
    });
    await runLighthouseChecks(step, {
      projectId,
      auditId,
      work,
      saveProgress: (progress) =>
        setLighthouseProgress(auditId, {
          lighthouseCompleted: base.completed + progress.completed,
          lighthouseFailed: base.failed + progress.failed,
        }),
    });
    // A chosen page deleted meanwhile was never checked: close the count.
    await pgStep(step, "close-lighthouse-run", DB_STEP, () =>
      failUnfinishedLighthouseChecks(auditId),
    );
  } catch (error) {
    console.error(
      `Lighthouse run for audit ${auditId} failed: ${describeError(error)}`,
    );
    await pgStep(step, "fail-lighthouse-run", DB_STEP, () =>
      failUnfinishedLighthouseChecks(auditId),
    );
    throw error;
  }
}
