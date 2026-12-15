import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { db } from "@/db";
import { account, googleWriteAttempts } from "@/db/schema";
import { GSC_OAUTH_PROVIDER_ID, type GoogleWriteKind } from "@/shared/gsc";

type AttemptResult =
  | "submitting"
  | "submitted"
  | "failed"
  | "uncertain"
  | "refused";

// Rows that hold the 24-hour window: sent, being sent, or maybe sent.
const LIVE: AttemptResult[] = ["submitting", "submitted", "uncertain"];

/** Sitemaps are limited per property, Indexing API notifications per page. */
function windowKey(kind: GoogleWriteKind, siteUrl: string, targetUrl: string) {
  return kind === "sitemap"
    ? eq(googleWriteAttempts.siteUrl, siteUrl)
    : eq(googleWriteAttempts.targetUrl, targetUrl);
}

/** The newest attempt that still holds the window, if any. */
async function lastLive(input: {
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
 * Writes the "submitting" row, then keeps it only if it is the earliest live
 * row in the window, so two requests racing past the check cannot both send.
 * Returns false (and marks the row refused) when another attempt won.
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
  since: Date;
}): Promise<boolean> {
  await db.insert(googleWriteAttempts).values({
    id: input.id,
    projectId: input.projectId,
    userId: input.userId,
    kind: input.kind,
    siteUrl: input.siteUrl,
    targetUrl: input.targetUrl,
    attestationVersion: input.attestationVersion,
    attested: true,
    result: "submitting",
    createdAt: input.now.toISOString(),
  });
  const [first] = await db
    .select({ id: googleWriteAttempts.id })
    .from(googleWriteAttempts)
    .where(
      and(
        eq(googleWriteAttempts.kind, input.kind),
        windowKey(input.kind, input.siteUrl, input.targetUrl),
        inArray(googleWriteAttempts.result, LIVE),
        gt(googleWriteAttempts.createdAt, input.since.toISOString()),
      ),
    )
    .orderBy(asc(googleWriteAttempts.createdAt), asc(googleWriteAttempts.id))
    .limit(1);
  if (first?.id === input.id) return true;
  await finish(input.id, "refused", "recently_submitted");
  return false;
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
  await db
    .update(googleWriteAttempts)
    .set({ result, error: error ?? null })
    .where(eq(googleWriteAttempts.id, id));
}

/** Scopes stored on the Search Console grant (comma-separated by upsertGrant). */
async function getGrantScopes(userId: string, accountId: string | null) {
  const [row] = await db
    .select({ id: account.id, scope: account.scope })
    .from(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GSC_OAUTH_PROVIDER_ID),
        accountId ? eq(account.accountId, accountId) : undefined,
      ),
    )
    .limit(1);
  if (!row) return null;
  return { id: row.id, scopes: (row.scope ?? "").split(",").filter(Boolean) };
}

async function setGrantScopes(grantId: string, scopes: string[]) {
  await db
    .update(account)
    .set({ scope: scopes.join(","), updatedAt: new Date() })
    .where(eq(account.id, grantId));
}

export const GoogleWriteRepository = {
  lastLive,
  reserve,
  recordRefusal,
  finish,
  getGrantScopes,
  setGrantScopes,
};
