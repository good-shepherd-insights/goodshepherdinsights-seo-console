import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { domainResults as savedResults } from "@/db/schema";

/** Keeps a fetched result; earlier fetches of the same request stay as history. */
async function save(input: {
  projectId: string;
  kind: string;
  target: string;
  requestKey: string;
  payload: unknown;
  fetchedAt: string;
  market: {
    locationCode: number | null;
    locationName: string | null;
    languageCode: string | null;
    reportedLocationCode: number | null;
    reportedLocationName: string | null;
  };
}) {
  await db.insert(savedResults).values({
    id: crypto.randomUUID(),
    projectId: input.projectId,
    kind: input.kind,
    domain: input.target,
    requestKey: input.requestKey,
    payload: JSON.stringify(input.payload),
    fetchedAt: input.fetchedAt,
    ...input.market,
  });
}

/** The newest stored result of any of these requests, however old. */
async function getNewest(projectId: string, requestKeys: string[]) {
  const [row] = await db
    .select({
      payload: savedResults.payload,
      fetchedAt: savedResults.fetchedAt,
      locationCode: savedResults.locationCode,
      locationName: savedResults.locationName,
    })
    .from(savedResults)
    .where(
      and(
        eq(savedResults.projectId, projectId),
        inArray(savedResults.requestKey, requestKeys),
      ),
    )
    .orderBy(desc(savedResults.fetchedAt))
    .limit(1);
  return row ? { ...row, payload: JSON.parse(row.payload) as unknown } : null;
}

/** Every stored result of this request, oldest first. */
async function listAll(projectId: string, requestKey: string) {
  const rows = await db
    .select({ payload: savedResults.payload })
    .from(savedResults)
    .where(
      and(
        eq(savedResults.projectId, projectId),
        eq(savedResults.requestKey, requestKey),
      ),
    )
    .orderBy(asc(savedResults.fetchedAt));
  return rows.map((row): unknown => JSON.parse(row.payload));
}

/** A project's stored results of one kind, newest first, with their market. */
async function listByKind(projectId: string, kind: string) {
  const rows = await db
    .select({
      target: savedResults.domain,
      payload: savedResults.payload,
      fetchedAt: savedResults.fetchedAt,
      locationCode: savedResults.locationCode,
      locationName: savedResults.locationName,
    })
    .from(savedResults)
    .where(
      and(eq(savedResults.projectId, projectId), eq(savedResults.kind, kind)),
    )
    .orderBy(desc(savedResults.fetchedAt));
  return rows.map((row) => ({
    ...row,
    payload: JSON.parse(row.payload) as unknown,
  }));
}

export const SavedResultRepository = { save, getNewest, listAll, listByKind };
