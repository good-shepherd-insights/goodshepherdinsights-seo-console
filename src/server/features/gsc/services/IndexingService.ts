import { GoogleWriteRepository } from "@/server/features/gsc/repositories/GoogleWriteRepository";
import {
  findLiveMarkup,
  propertyContains,
  type LiveMarkup,
} from "@/server/features/gsc/googleWriteChecks";
import { GOOGLE_WRITE_ATTESTATIONS } from "@/shared/gsc";
import {
  attestationIsCurrent,
  canWrite,
  classifySendError,
  clientFor,
  hasWriteGrant,
  loadConnection,
  nextAllowed,
  permissionLevel,
  requireWriter,
  type WriteContext,
} from "./googleWriteAccess";

/**
 * "Submit to Google": Indexing API `urlNotifications.publish` for one page,
 * offered only for pages whose JSON-LD has a JobPosting or a VideoObject
 * with a BroadcastEvent, checked by fetching the page at the time. Google
 * takes these only from a property Owner. One notification per page per 24
 * hours. Ported from burns-gsc (lib/indexing.mjs submitUrls,
 * getUrlSubmissionStatus).
 */

async function lastSent(projectId: string, siteUrl: string, url: string) {
  const row = await GoogleWriteRepository.lastLive({
    projectId,
    kind: "indexing",
    siteUrl,
    targetUrl: url,
    // Every send, for "Last sent"; callers compare nextAt for the window.
    since: new Date(0),
  });
  return row
    ? { sentAt: row.createdAt, nextAt: nextAllowed(row.createdAt) }
    : null;
}

/** Page-detail state. Fetches the page (the user's own site, free) to read
 *  its structured data; calls nothing at Google. */
async function getPageState(ctx: WriteContext, url: string) {
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { status: "not_connected" as const };
  if (!propertyContains(connection.siteUrl, url))
    return { status: "not_on_property" as const, siteUrl: connection.siteUrl };
  const found = await findLiveMarkup(url);
  if ("problem" in found)
    return { status: "unreadable" as const, problem: found.problem };
  if (!found.markup) return { status: "not_eligible" as const };
  return {
    status: "eligible" as const,
    markup: found.markup,
    canManage: canWrite(ctx),
    granted: await hasWriteGrant(connection, "indexing"),
    lastSent: await lastSent(ctx.projectId, connection.siteUrl, url),
  };
}

type Preflight =
  | { status: "not_connected" | "needs_permission" | "not_owner" }
  | { status: "not_on_property" | "markup_removed" }
  | { status: "unreadable"; problem: string }
  | { status: "recently_sent"; sentAt: string; nextAt: string }
  | { status: "ready"; markup: LiveMarkup };

/** The dry run before the confirm popup, and again before every send. */
async function preflight(ctx: WriteContext, url: string): Promise<Preflight> {
  requireWriter(ctx);
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { status: "not_connected" };
  if (!propertyContains(connection.siteUrl, url))
    return { status: "not_on_property" };
  if (!(await hasWriteGrant(connection, "indexing")))
    return { status: "needs_permission" };
  if ((await permissionLevel(connection)) !== "siteOwner")
    return { status: "not_owner" };
  const found = await findLiveMarkup(url);
  if ("problem" in found)
    return { status: "unreadable", problem: found.problem };
  if (!found.markup) return { status: "markup_removed" };
  const recent = await lastSent(ctx.projectId, connection.siteUrl, url);
  if (recent && new Date(recent.nextAt) > new Date())
    return { status: "recently_sent", ...recent };
  return { status: "ready", markup: found.markup };
}

/** The attested send, then Google's own record read back. */
async function publish(
  ctx: WriteContext,
  input: { url: string; attestationVersion: string },
) {
  requireWriter(ctx);
  const kind = "indexing" as const;
  if (!attestationIsCurrent(kind, input.attestationVersion))
    return { status: "stale_attestation" as const };
  const checked = await preflight(ctx, input.url);
  const connection = await loadConnection(ctx.projectId);
  if (!connection || checked.status === "not_connected") return checked;
  const record = {
    projectId: ctx.projectId,
    userId: ctx.userId,
    kind,
    siteUrl: connection.siteUrl,
    targetUrl: input.url,
    attestationVersion: GOOGLE_WRITE_ATTESTATIONS[kind].version,
  };
  if (checked.status !== "ready") {
    await GoogleWriteRepository.recordRefusal({
      ...record,
      error: checked.status,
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
  ) {
    const recent = await lastSent(ctx.projectId, connection.siteUrl, input.url);
    return {
      status: "recently_sent" as const,
      sentAt: recent?.sentAt ?? now.toISOString(),
      nextAt: recent?.nextAt ?? nextAllowed(now.toISOString()),
    };
  }
  const client = clientFor(connection);
  try {
    await client.publishUrlUpdated(input.url);
  } catch (error) {
    const failure = classifySendError(error);
    await GoogleWriteRepository.finish(id, failure.result, failure.message);
    return { status: "failed" as const, message: failure.message };
  }
  await GoogleWriteRepository.finish(id, "submitted");
  // Google does not always keep a record it can return; the send stands.
  const metadata = await client
    .getUrlNotificationMetadata(input.url)
    .catch(() => null);
  return {
    status: "sent" as const,
    sentAt: now.toISOString(),
    nextAt: nextAllowed(now.toISOString()),
    googleReceivedAt: metadata?.latestUpdate?.notifyTime ?? null,
  };
}

export const IndexingService = { getPageState, preflight, publish };
