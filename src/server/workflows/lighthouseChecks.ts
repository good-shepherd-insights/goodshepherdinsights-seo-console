import type { WorkflowStep } from "cloudflare:workers";
import {
  failedLighthouseFetch,
  fetchLighthouseResult,
  storeLighthouseResult,
} from "@/server/lib/audit/lighthouse";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { pgStep } from "@/server/workflows/pgStep";
import {
  LIGHTHOUSE_FETCH_STEP,
  LIGHTHOUSE_PERSIST_STEP,
} from "@/server/workflows/auditStepConfigs";

/**
 * URLs fetched concurrently per wave. Each URL runs mobile + desktop, so one
 * wave holds up to 10 PageSpeed Insights checks in flight, and the next wave
 * starts only when the slowest one ends. At roughly 15 seconds a check that
 * is about 60 checks per 100 seconds, well under Google's 400; the aux
 * worker's parse lock serializes the memory-heavy payload parsing behind them.
 */
const LIGHTHOUSE_URL_CONCURRENCY = 5;

type LighthouseWork = Array<{ url: string; pageId: string }>;

/**
 * Runs mobile + desktop checks for each page in waves and stores them.
 * `saveProgress` gets this run's running totals inside each persist step.
 */
export async function runLighthouseChecks(
  step: WorkflowStep,
  params: {
    projectId: string;
    auditId: string;
    work: LighthouseWork;
    saveProgress: (progress: {
      completed: number;
      failed: number;
    }) => Promise<void>;
  },
) {
  const { projectId, auditId, work, saveProgress } = params;
  let completedChecks = 0;
  let failedChecks = 0;
  for (
    let chunkStart = 0;
    chunkStart < work.length;
    chunkStart += LIGHTHOUSE_URL_CONCURRENCY
  ) {
    const chunk = work.slice(
      chunkStart,
      chunkStart + LIGHTHOUSE_URL_CONCURRENCY,
    );

    // The checks are checkpointed separately from all storage, so a later
    // R2/DB/progress failure does not run them again. One URL groups its
    // mobile + desktop checks into one compact checkpoint. allSettled, not
    // all: a rejected step must not orphan the sibling checks mid-flight —
    // their checkpoints complete and persist below either way.
    const settled = await Promise.allSettled(
      chunk.map(({ url, pageId }, chunkOffset) =>
        pgStep(
          step,
          `lighthouse-fetch-${chunkStart + chunkOffset + 1}`,
          LIGHTHOUSE_FETCH_STEP,
          () =>
            Promise.all([
              fetchLighthouseResult(url, pageId, "mobile"),
              fetchLighthouseResult(url, pageId, "desktop"),
            ]),
        ),
      ),
    );
    const fetched = settled.flatMap((outcome, chunkOffset) => {
      if (outcome.status === "fulfilled") return outcome.value;
      // Step timeout or engine failure — provider errors never reject here
      // (the audit-layer fetch converts them into errorMessage results).
      const { url, pageId } = chunk[chunkOffset];
      const message =
        outcome.reason instanceof Error
          ? outcome.reason.message
          : String(outcome.reason);
      return (["mobile", "desktop"] as const).map((strategy) =>
        failedLighthouseFetch(url, pageId, strategy, message),
      );
    });

    const chunkIndex = Math.floor(chunkStart / LIGHTHOUSE_URL_CONCURRENCY) + 1;
    const priorCompleted = completedChecks;
    const priorFailed = failedChecks;
    const counts = await pgStep(
      step,
      `lighthouse-persist-chunk-${chunkIndex}`,
      LIGHTHOUSE_PERSIST_STEP,
      async () => {
        const results = await Promise.all(
          fetched.map((result) =>
            storeLighthouseResult({
              projectId,
              auditId,
              fetched: result,
            }),
          ),
        );
        await AuditRepository.insertLighthouseResults(auditId, results);

        const failed = results.filter((result) => result.errorMessage).length;
        const completed = results.length - failed;
        await saveProgress({
          completed: priorCompleted + completed,
          failed: priorFailed + failed,
        });
        return { completed, failed };
      },
    );

    completedChecks += counts.completed;
    failedChecks += counts.failed;
  }
}
