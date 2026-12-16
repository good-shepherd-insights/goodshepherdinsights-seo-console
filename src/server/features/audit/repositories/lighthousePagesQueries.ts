/**
 * Reads and writes behind "Lighthouse test: choose your pages": the crawled
 * pages a person may pick, and the audit's Lighthouse counters while a run
 * of chosen pages goes. Beside AuditRepository to keep that file under the
 * file-size limit.
 */
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLighthouseResults, auditPages, audits } from "@/db/schema";

/** Pages that loaded (2xx), the only ones a Lighthouse check can measure. */
export function listLoadedPages(auditId: string) {
  return db
    .select({
      id: auditPages.id,
      url: auditPages.url,
      statusCode: auditPages.statusCode,
      fetchClass: auditPages.fetchClass,
    })
    .from(auditPages)
    .where(
      and(
        eq(auditPages.auditId, auditId),
        gte(auditPages.statusCode, 200),
        lt(auditPages.statusCode, 300),
        eq(auditPages.fetchClass, "ok"),
      ),
    );
}

/** Ids of the pages that already have a Lighthouse result, passed or failed. */
export async function listTestedPageIds(auditId: string) {
  const rows = await db
    .selectDistinct({ pageId: auditLighthouseResults.pageId })
    .from(auditLighthouseResults)
    .where(eq(auditLighthouseResults.auditId, auditId));
  return rows.map((row) => row.pageId);
}

/**
 * Raises the audit's Lighthouse total for a new run, only if no run is still
 * going (every counted check has finished) and nobody claimed it meanwhile.
 * Two people pressing the button at once: one wins, the other gets false.
 */
export async function claimLighthouseRun(
  auditId: string,
  fromTotal: number,
  toTotal: number,
) {
  const claimed = await db
    .update(audits)
    .set({ lighthouseTotal: toTotal })
    .where(
      and(
        eq(audits.id, auditId),
        eq(audits.lighthouseTotal, fromTotal),
        sql`${audits.lighthouseCompleted} + ${audits.lighthouseFailed} = ${fromTotal}`,
      ),
    )
    .returning({ id: audits.id });
  return claimed.length > 0;
}

/** Gives back a claim whose run never started. */
export async function releaseLighthouseRun(
  auditId: string,
  claimedTotal: number,
  fromTotal: number,
) {
  await db
    .update(audits)
    .set({ lighthouseTotal: fromTotal })
    .where(
      and(eq(audits.id, auditId), eq(audits.lighthouseTotal, claimedTotal)),
    );
}

export async function setLighthouseProgress(
  auditId: string,
  progress: { lighthouseCompleted: number; lighthouseFailed: number },
) {
  await db.update(audits).set(progress).where(eq(audits.id, auditId));
}

/** Counts every unfinished check of a stopped run as failed. */
export async function failUnfinishedLighthouseChecks(auditId: string) {
  await db
    .update(audits)
    .set({
      lighthouseFailed: sql`${audits.lighthouseTotal} - ${audits.lighthouseCompleted}`,
    })
    .where(eq(audits.id, auditId));
}
