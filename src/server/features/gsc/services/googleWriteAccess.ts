import { requireOrgPermission } from "@/server/auth/org-gate";
import { hasOrgPermission } from "@/lib/org-permissions";
import { getGoogleAccessMode } from "@/server/features/google/googleAccess";
import {
  createGoogleAuthorizationUrl,
  GSC_INTEGRATION,
} from "@/server/features/google/googleOAuth";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { GoogleWriteRepository } from "@/server/features/gsc/repositories/GoogleWriteRepository";
import { createGscClient } from "@/server/lib/gscClient";
import { GscApiError } from "@/server/lib/gscErrors";
import {
  GOOGLE_WRITE_ATTESTATIONS,
  GOOGLE_WRITE_SCOPES,
  GOOGLE_WRITE_WINDOW_MS,
  type GoogleWriteKind,
} from "@/shared/gsc";

/**
 * What both Google writes (sitemap submit, Indexing API) share: the owner or
 * admin gate, the project's Search Console connection, the write permission
 * allowed on that connection (and held by its Google grant), and the attempt
 * record. Writes use the grant of the
 * member who connected Search Console, so only that member can add a
 * permission to it.
 */

export type WriteContext = { userId: string; role: string; projectId: string };

export function canWrite(ctx: Pick<WriteContext, "role">) {
  return hasOrgPermission(ctx.role, { integration: ["manage"] });
}

export function requireWriter(ctx: WriteContext) {
  requireOrgPermission(ctx, { integration: ["manage"] });
}

export async function loadConnection(projectId: string) {
  return GscConnectionRepository.getByProjectId(projectId);
}

type Connection = NonNullable<Awaited<ReturnType<typeof loadConnection>>>;

export function clientFor(connection: Connection) {
  return createGscClient({
    userId: connection.connectedByUserId,
    gscAccountId: connection.gscAccountId ?? undefined,
  });
}

/** Behind the Every App gateway the gateway holds Google, so there is no
 *  grant here to add a permission to. */
async function writesAvailable() {
  return (await getGoogleAccessMode()) !== "gateway";
}

/** Allowed for this project and still held at Google. */
export async function hasWriteGrant(
  connection: Connection,
  kind: GoogleWriteKind,
) {
  const allowed =
    kind === "sitemap"
      ? connection.sitemapWritesAllowed
      : connection.indexingWritesAllowed;
  if (!allowed || !(await writesAvailable())) return false;
  const scopes = await GoogleWriteRepository.getGrantScopes(
    connection.connectedByUserId,
    connection.gscAccountId,
  );
  return scopes.includes(GOOGLE_WRITE_SCOPES[kind]);
}

/** The Search Console permission level of the connected account on the
 *  property: siteOwner, siteFullUser, siteRestrictedUser, or null. */
export async function permissionLevel(connection: Connection) {
  const sites = await clientFor(connection).listSites();
  return (
    sites.find((site) => site.siteUrl === connection.siteUrl)
      ?.permissionLevel ?? null
  );
}

export function windowStart(now: Date) {
  return new Date(now.getTime() - GOOGLE_WRITE_WINDOW_MS);
}

export function nextAllowed(sentAt: string) {
  return new Date(
    new Date(sentAt).getTime() + GOOGLE_WRITE_WINDOW_MS,
  ).toISOString();
}

export function attestationIsCurrent(kind: GoogleWriteKind, version: string) {
  return GOOGLE_WRITE_ATTESTATIONS[kind].version === version;
}

/**
 * Only a definite refusal from Google frees the window. A timeout or server
 * error may have been accepted, so it is recorded as uncertain and still
 * blocks a repeat for 24 hours.
 */
export function classifySendError(error: unknown) {
  const definite =
    error instanceof GscApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408;
  const message =
    error instanceof GscApiError && error.status === 429
      ? "Google’s daily limit for this is reached. Try again tomorrow."
      : error instanceof Error
        ? error.message
        : "Sending failed.";
  return {
    result: definite ? ("failed" as const) : ("uncertain" as const),
    message: definite
      ? message
      : `${message} Google may still have received it, so the next try opens in 24 hours.`,
  };
}

/** Status for the Allow boxes and Project settings. */
export async function getWriteAccess(ctx: WriteContext) {
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { connected: false as const };
  const [sitemap, indexing, available] = await Promise.all([
    hasWriteGrant(connection, "sitemap"),
    hasWriteGrant(connection, "indexing"),
    writesAvailable(),
  ]);
  return {
    connected: true as const,
    siteUrl: connection.siteUrl,
    canManage: canWrite(ctx),
    writesAvailable: available,
    isConnector: connection.connectedByUserId === ctx.userId,
    connectedByEmail: connection.connectedAccountEmail,
    granted: { sitemap, indexing },
  };
}

/** The consent URL that adds one write permission to the grant. */
export async function startWriteGrant(
  ctx: WriteContext,
  input: { kind: GoogleWriteKind; callbackURL: string; publicOrigin: string },
) {
  requireWriter(ctx);
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { status: "not_connected" as const };
  if (!(await writesAvailable())) return { status: "unavailable" as const };
  if (connection.connectedByUserId !== ctx.userId) {
    return {
      status: "not_connector" as const,
      connectedByEmail: connection.connectedAccountEmail,
    };
  }
  const url = await createGoogleAuthorizationUrl({
    integration: GSC_INTEGRATION,
    userId: ctx.userId,
    callbackURL: input.callbackURL,
    publicOrigin: input.publicOrigin,
    addScope: {
      loginHint: connection.gscAccountId ?? undefined,
      projectId: ctx.projectId,
      kind: input.kind,
    },
  });
  return { status: "redirect" as const, url };
}

/**
 * "Take this back": this project stops allowing that write until it is given
 * again. Google revokes per grant, not per scope, so revoking at Google would
 * also end the read connection.
 */
export async function forgetWriteGrant(
  ctx: WriteContext,
  kind: GoogleWriteKind,
) {
  requireWriter(ctx);
  const connection = await loadConnection(ctx.projectId);
  if (!connection) return { forgotten: false };
  await GoogleWriteRepository.setWriteAllowed({
    projectId: ctx.projectId,
    connectedByUserId: connection.connectedByUserId,
    kind,
    allowed: false,
  });
  return { forgotten: true };
}
