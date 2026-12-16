import { GoogleWriteRepository } from "@/server/features/gsc/repositories/GoogleWriteRepository";
import {
  checkSitemapFile,
  type SitemapCheck,
} from "@/server/features/gsc/googleWriteChecks";
import type { GscSitemap } from "@/server/lib/gscClient";
import { GOOGLE_WRITE_ATTESTATIONS } from "@/shared/gsc";
import {
  attestationIsCurrent,
  classifySendError,
  clientFor,
  getWriteAccess,
  hasWriteGrant,
  loadConnection,
  nextAllowed,
  permissionLevel,
  requireWriter,
  windowStart,
  type WriteContext,
} from "./googleWriteAccess";

/**
 * Search Console sitemaps: the list (read-only scope, on request), and a
 * submit that runs only after the checks pass and the user attests. At most
 * one submit per property per 24 hours. Ported from burns-gsc
 * (lib/indexing.mjs listSitemaps, preflightSitemap, submitSitemap).
 */

function toRow(sitemap: GscSitemap) {
  const sum = (field: "submitted" | "indexed") =>
    (sitemap.contents ?? []).reduce(
      (total, content) => total + Number(content[field] ?? 0),
      0,
    );
  return {
    path: sitemap.path,
    isPending: Boolean(sitemap.isPending),
    isIndex: Boolean(sitemap.isSitemapsIndex),
    lastSubmitted: sitemap.lastSubmitted ?? null,
    lastDownloaded: sitemap.lastDownloaded ?? null,
    submitted: sum("submitted"),
    indexed: sum("indexed"),
    warnings: Number(sitemap.warnings ?? 0),
    errors: Number(sitemap.errors ?? 0),
  };
}

async function lastSubmit(projectId: string, siteUrl: string, now: Date) {
  const row = await GoogleWriteRepository.lastLive({
    projectId,
    kind: "sitemap",
    siteUrl,
    targetUrl: "",
    since: windowStart(now),
  });
  return row
    ? {
        targetUrl: row.targetUrl,
        sentAt: row.createdAt,
        nextAt: nextAllowed(row.createdAt),
      }
    : null;
}

/** Read on request only: one free Search Console call. */
async function listSitemaps(ctx: WriteContext) {
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { connected: false as const };
  const sitemaps = await clientFor(connection).listSitemaps(connection.siteUrl);
  return {
    connected: true as const,
    siteUrl: connection.siteUrl,
    sitemaps: sitemaps.map(toRow),
    lastSubmit: await lastSubmit(ctx.projectId, connection.siteUrl, new Date()),
  };
}

/** Submit-panel state: whether the permission is given and when the next
 *  submit opens. Reads only the app's own records. */
async function getSubmitState(ctx: WriteContext) {
  const access = await getWriteAccess(ctx);
  if (!access.connected) return access;
  return {
    ...access,
    lastSubmit: await lastSubmit(ctx.projectId, access.siteUrl, new Date()),
  };
}

type Preflight =
  | { status: "not_connected" | "needs_permission" }
  | { status: "no_access"; level: string | null }
  | {
      status: "checked";
      checks: SitemapCheck[];
      lastSubmit: Awaited<ReturnType<typeof lastSubmit>>;
      ready: boolean;
    };

/** Step 1 of the design, run again server-side before every send. Fetches
 *  the sitemap from the user's site; sends nothing to Google. */
async function preflight(ctx: WriteContext, url: string): Promise<Preflight> {
  requireWriter(ctx);
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { status: "not_connected" };
  if (!(await hasWriteGrant(connection, "sitemap")))
    return { status: "needs_permission" };
  // Submitting a sitemap needs Owner or Full in Search Console.
  const level = await permissionLevel(connection);
  if (level !== "siteOwner" && level !== "siteFullUser")
    return { status: "no_access", level };
  const checks = await checkSitemapFile(connection.siteUrl, url);
  const recent = await lastSubmit(
    ctx.projectId,
    connection.siteUrl,
    new Date(),
  );
  // The client words this one from lastSubmit, in the viewer's time zone.
  checks.push({
    name: "Not sent in the last 24 hours",
    state: recent ? "fail" : "pass",
  });
  return {
    status: "checked",
    checks,
    lastSubmit: recent,
    ready: checks.every((check) => check.state === "pass"),
  };
}

/** Step 2: the attested send. Refuses unless every check passes again. */
async function submit(
  ctx: WriteContext,
  input: { url: string; attestationVersion: string },
) {
  requireWriter(ctx);
  const kind = "sitemap" as const;
  if (!attestationIsCurrent(kind, input.attestationVersion))
    return { status: "stale_attestation" as const };
  const connection = await loadConnection(ctx.projectId);
  const checked = await preflight(ctx, input.url);
  if (!connection || checked.status !== "checked") return checked;
  const record = {
    projectId: ctx.projectId,
    userId: ctx.userId,
    kind,
    siteUrl: connection.siteUrl,
    targetUrl: input.url,
    attestationVersion: GOOGLE_WRITE_ATTESTATIONS[kind].version,
  };
  if (!checked.ready) {
    await GoogleWriteRepository.recordRefusal({
      ...record,
      error: "checks_failed",
    });
    return checked;
  }
  const id = crypto.randomUUID();
  const now = new Date();
  if (
    !(await GoogleWriteRepository.reserve({
      ...record,
      id,
      now,
    }))
  )
    return { status: "recently_sent" as const };
  const client = clientFor(connection);
  try {
    await client.submitSitemap(connection.siteUrl, input.url);
  } catch (error) {
    const failure = classifySendError(error);
    await GoogleWriteRepository.finish(id, failure.result, failure.message);
    return { status: "failed" as const, message: failure.message };
  }
  await GoogleWriteRepository.finish(id, "submitted");
  // Listed is not processed: Google downloads the file later.
  const sitemap = await client
    .getSitemap(connection.siteUrl, input.url)
    .then(toRow)
    .catch(() => null);
  return {
    status: "submitted" as const,
    sentAt: now.toISOString(),
    nextAt: nextAllowed(now.toISOString()),
    sitemap,
  };
}

export const SitemapService = {
  listSitemaps,
  getSubmitState,
  preflight,
  submit,
};
