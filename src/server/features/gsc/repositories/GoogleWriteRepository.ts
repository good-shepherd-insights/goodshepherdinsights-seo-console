import { and, desc, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  account,
  googleWriteAttempts,
  googleWriteLocks,
  gscConnections,
} from "@/db/schema";
import {
  GOOGLE_WRITE_WINDOW_MS,
  GSC_OAUTH_PROVIDER_ID,
  type GoogleWriteKind,
} from "@/shared/gsc";

type AttemptResult =
  | "submitting"
  | "submitted"
  | "failed"
  | "uncertain"
  | "refused";

// Rows that hold the 24-hour window: sent, being sent, or maybe sent.
const LIVE: AttemptResult[] = ["submitting", "submitted", "uncertain"];

/** Sitemaps are limited per property, Indexing API notifications per page,
 *  each within one project. */
function windowKey(kind: GoogleWriteKind, siteUrl: string, targetUrl: string) {
  return kind === "sitemap"
    ? eq(googleWriteAttempts.siteUrl, siteUrl)
    : eq(googleWriteAttempts.targetUrl, targetUrl);
}

function lockKey(input: {
  projectId: string;
  kind: string;
  siteUrl: string;
  targetUrl: string;
}) {
  const target = input.kind === "sitemap" ? input.siteUrl : input.targetUrl;
  return `${input.projectId}:${input.kind}:${target}`;
}

/** The newest attempt that still holds the window, if any. */
async function lastLive(input: {
  projectId: string;
  kind: GoogleWriteKind;
  siteUrl: string;
  targetUrl: string;
  since: Date;
}) {
  const [row] = await db
    .select({
      targetUrl: googleWriteAttempts.targetUrl,
      createdAt: googleWriteAttempts.createdAt,
    })
    .from(googleWriteAttempts)
    .where(
      and(
        eq(googleWriteAttempts.projectId, input.projectId),
        eq(googleWriteAttempts.kind, input.kind),
        windowKey(input.kind, input.siteUrl, input.targetUrl),
        inArray(googleWriteAttempts.result, LIVE),
        gt(googleWriteAttempts.createdAt, input.since.toISOString()),
      ),
    )
    .orderBy(desc(googleWriteAttempts.createdAt))
    .limit(1);
  return row ?? null;
}

/**
 * Takes the window's lock with one conditional upsert (it only succeeds when
 * the lock is free or expired), then records the "submitting" attempt. Two
 * racing requests cannot both win. Returns false, recording a refusal, when
 * the window is already held.
 */
async function reserve(input: {
  id: string;
  projectId: string;
  userId: string;
  kind: GoogleWriteKind;
  siteUrl: string;
  targetUrl: string;
  attestationVersion: string;
  now: Date;
}): Promise<boolean> {
  const now = input.now.toISOString();
  const lockedUntil = new Date(
    input.now.getTime() + GOOGLE_WRITE_WINDOW_MS,
  ).toISOString();
  const taken = await db
    .insert(googleWriteLocks)
    .values({ key: lockKey(input), lockedUntil })
    .onConflictDoUpdate({
      target: googleWriteLocks.key,
      set: { lockedUntil },
      setWhere: lt(googleWriteLocks.lockedUntil, now),
    })
    .returning({ key: googleWriteLocks.key });
  const row = {
    id: input.id,
    projectId: input.projectId,
    userId: input.userId,
    kind: input.kind,
    siteUrl: input.siteUrl,
    targetUrl: input.targetUrl,
    attestationVersion: input.attestationVersion,
    attested: true,
    createdAt: now,
  };
  if (taken.length === 0) {
    await db.insert(googleWriteAttempts).values({
      ...row,
      result: "refused",
      error: "recently_submitted",
    });
    return false;
  }
  await db.insert(googleWriteAttempts).values({ ...row, result: "submitting" });
  return true;
}

/** An attested attempt a guard refused before anything was sent. */
async function recordRefusal(input: {
  projectId: string;
  userId: string;
  kind: GoogleWriteKind;
  siteUrl: string;
  targetUrl: string;
  attestationVersion: string;
  error: string;
}) {
  await db.insert(googleWriteAttempts).values({
    id: crypto.randomUUID(),
    ...input,
    attested: true,
    result: "refused",
    createdAt: new Date().toISOString(),
  });
}

async function finish(id: string, result: AttemptResult, error?: string) {
  const [attempt] = await db
    .update(googleWriteAttempts)
    .set({ result, error: error ?? null })
    .where(eq(googleWriteAttempts.id, id))
    .returning({
      projectId: googleWriteAttempts.projectId,
      kind: googleWriteAttempts.kind,
      siteUrl: googleWriteAttempts.siteUrl,
      targetUrl: googleWriteAttempts.targetUrl,
    });
  // Only a definite refusal from Google frees the window (classifySendError).
  if (result === "failed" && attempt) {
    await db
      .update(googleWriteLocks)
      .set({ lockedUntil: new Date().toISOString() })
      .where(eq(googleWriteLocks.key, lockKey(attempt)));
  }
}

/** Scopes Google holds on the Search Console grant (comma-separated by
 *  upsertGrant). */
async function getGrantScopes(userId: string, accountId: string | null) {
  const [row] = await db
    .select({ scope: account.scope })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GSC_OAUTH_PROVIDER_ID),
        accountId ? eq(account.accountId, accountId) : undefined,
      ),
    )
    .limit(1);
  return (row?.scope ?? "").split(",").filter(Boolean);
}

const ALLOWED_COLUMN = {
  sitemap: "sitemapWritesAllowed",
  indexing: "indexingWritesAllowed",
} as const;

/** Records the yes (or takes it back) on this project's connection only. The
 *  connector check keeps a later reconnect by someone else from inheriting it. */
async function setWriteAllowed(input: {
  projectId: string;
  connectedByUserId: string;
  kind: GoogleWriteKind;
  allowed: boolean;
}) {
  await db
    .update(gscConnections)
    .set({ [ALLOWED_COLUMN[input.kind]]: input.allowed })
    .where(
      and(
        eq(gscConnections.projectId, input.projectId),
        eq(gscConnections.connectedByUserId, input.connectedByUserId),
      ),
    );
}

export const GoogleWriteRepository = {
  lastLive,
  reserve,
  recordRefusal,
  finish,
  getGrantScopes,
  setWriteAllowed,
};
