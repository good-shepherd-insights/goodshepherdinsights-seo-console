import { env } from "cloudflare:workers";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import {
  claimLighthouseRun,
  failUnfinishedLighthouseChecks,
  listLoadedPages,
  listTestedPageIds,
  releaseLighthouseRun,
} from "@/server/features/audit/repositories/lighthousePagesQueries";
import { selectLighthouseSample } from "@/server/lib/audit/lighthouse";
import { detectUrlTemplate } from "@/server/lib/audit/url-utils";
import { AppError } from "@/server/lib/errors";
import {
  isWorkflowActive,
  readWorkflowStatus,
  startWorkflow,
} from "@/server/lib/startWorkflow";
import { AuditStatus } from "@/shared/audit-status";
import { LIGHTHOUSE_MAX_PAGES } from "@/shared/audit-limits";
import { auditNotFound } from "@/shared/errors";

async function requireAudit(auditId: string, projectId: string) {
  const audit = await AuditRepository.getAuditForProject(auditId, projectId);
  if (!audit) throw new AppError(auditNotFound.code, auditNotFound.message);
  return audit;
}

/** A run's instance id follows from the total it claimed. */
function runInstanceId(auditId: string, total: number) {
  return `${auditId}-lighthouse-${total}`;
}

type Audit = Awaited<ReturnType<typeof requireAudit>>;

/**
 * Whether an extra Lighthouse run is still going. One whose instance stopped
 * without closing its count (terminated, or lost) has its unfinished checks
 * failed here, so it can't block the audit for good.
 */
async function isRunGoing(audit: Audit) {
  const done = audit.lighthouseCompleted + audit.lighthouseFailed;
  if (done >= audit.lighthouseTotal) return false;
  const status = await readWorkflowStatus(
    env.SITE_AUDIT_WORKFLOW,
    runInstanceId(audit.id, audit.lighthouseTotal),
  );
  // A failed lookup is no proof the run stopped.
  if (status === null || (status !== "missing" && isWorkflowActive(status))) {
    return true;
  }
  await failUnfinishedLighthouseChecks(audit.id);
  return false;
}

/** The finished audit's loaded pages, which of them are tested, the sample. */
async function getChoices(auditId: string, projectId: string) {
  const audit = await requireAudit(auditId, projectId);
  if (audit.status !== AuditStatus.Completed) {
    return {
      pages: [],
      testedIds: [],
      sampleIds: [],
      limit: LIGHTHOUSE_MAX_PAGES,
      running: null,
    };
  }
  const [pages, testedIds, going] = await Promise.all([
    listLoadedPages(auditId),
    listTestedPageIds(auditId),
    isRunGoing(audit),
  ]);
  const sample = new Set(
    selectLighthouseSample(
      pages.map((page) => ({ ...page, statusCode: page.statusCode ?? 0 })),
      audit.startUrl,
      "auto",
    ),
  );
  return {
    pages: pages.map(({ id, url }) => ({
      id,
      url,
      template: detectUrlTemplate(new URL(url).pathname),
    })),
    testedIds,
    sampleIds: pages.filter((page) => sample.has(page.url)).map((p) => p.id),
    limit: LIGHTHOUSE_MAX_PAGES,
    running: going
      ? {
          total: audit.lighthouseTotal,
          done: audit.lighthouseCompleted + audit.lighthouseFailed,
        }
      : null,
  };
}

/** Starts Lighthouse on chosen pages of a finished audit. */
async function start(input: {
  auditId: string;
  projectId: string;
  pageIds: string[];
}) {
  const audit = await requireAudit(input.auditId, input.projectId);
  if (audit.status !== AuditStatus.Completed) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Lighthouse pages can be chosen once the audit has finished.",
    );
  }
  if (await isRunGoing(audit)) {
    throw new AppError(
      "CONFLICT",
      "A Lighthouse test is already running on this audit. Wait for it to finish.",
    );
  }
  const [pages, testedIds] = await Promise.all([
    listLoadedPages(input.auditId),
    listTestedPageIds(input.auditId),
  ]);
  const loaded = new Set(pages.map((page) => page.id));
  const tested = new Set(testedIds);
  const pageIds = [...new Set(input.pageIds)].filter((id) => !tested.has(id));
  if (pageIds.length === 0) {
    throw new AppError("VALIDATION_ERROR", "Choose at least one new page.");
  }
  if (pageIds.some((id) => !loaded.has(id))) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Lighthouse can only test pages this audit loaded.",
    );
  }
  if (tested.size + pageIds.length > LIGHTHOUSE_MAX_PAGES) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Your plan allows ${LIGHTHOUSE_MAX_PAGES} pages per audit. ${tested.size} are already tested.`,
    );
  }

  // Re-read after the stuck-run check, which may have moved the counters.
  const current = await requireAudit(input.auditId, input.projectId);
  const fromTotal = current.lighthouseTotal;
  const toTotal = fromTotal + pageIds.length * 2;
  if (!(await claimLighthouseRun(input.auditId, fromTotal, toTotal))) {
    throw new AppError(
      "CONFLICT",
      "A Lighthouse test is already running on this audit. Wait for it to finish.",
    );
  }
  const id = runInstanceId(input.auditId, toTotal);
  try {
    await startWorkflow(
      env.SITE_AUDIT_WORKFLOW,
      {
        id,
        params: {
          kind: "lighthouse-pages",
          auditId: input.auditId,
          projectId: input.projectId,
          pageIds,
          base: {
            completed: current.lighthouseCompleted,
            failed: current.lighthouseFailed,
          },
        },
      },
      "lighthouse pages",
    );
  } catch (error) {
    // Nothing runs, so nothing may stay counted as running.
    await releaseLighthouseRun(input.auditId, toTotal, fromTotal);
    throw error;
  }
  return { pages: pageIds.length };
}

export const LighthousePagesService = { getChoices, start } as const;
