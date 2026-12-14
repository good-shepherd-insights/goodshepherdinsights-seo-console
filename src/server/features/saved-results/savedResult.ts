import { getRequest } from "@tanstack/react-start/server";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import { buildCacheKey, skipCacheWrittenBefore } from "@/server/lib/r2-cache";
import { watchReportedMarket } from "@/server/lib/dataforseo/reported-market";
import { AppError } from "@/server/lib/errors";
import { REFRESH_HEADER, SAVED_ONLY_HEADER } from "@/shared/saved-results";

/**
 * Every result the app fetches goes through here, from its server function.
 * It opens the newest saved copy of the request, however old; only the app's
 * Refresh fetches again. Each fetch is kept with its date, as history.
 * Agents call the services directly and keep the cache's expiry; their
 * results are kept as typed history by the DataForSEO client (features/history).
 */
export async function savedResult<T extends object>(input: {
  kind: string;
  context: { projectId: string; organizationId: string };
  /** The site, keyword or brand the result is about. */
  target: string;
  /**
   * The request, hashed with the organization into the key its results are
   * stored under; or a ready key (a tool's cache key, used since before this).
   */
  request: Record<string, unknown> | string;
  fetch: () => Promise<T>;
  /**
   * Requests this result was saved under before its key changed: read when
   * nothing newer is saved, never written.
   */
  legacyRequests?: Array<Record<string, unknown>>;
  /** False for a result that must not be kept, such as "not connected". */
  keep?: (result: T) => boolean;
  /** The market sent, when `request` is a ready key that doesn't show it. */
  market?: {
    locationCode: number;
    locationName?: string | null;
    languageCode: string;
  };
}): Promise<T & { savedAt: string; savedArea: SavedArea }> {
  const { projectId, organizationId } = input.context;
  // Rows are found by project too, so the key needs no projectId.
  const keyOf = (request: Record<string, unknown>) =>
    buildCacheKey(`saved:${input.kind}`, {
      ...request,
      projectId: undefined,
      organizationId,
    });
  const requestKey =
    typeof input.request === "string"
      ? input.request
      : await keyOf(input.request);
  const readKeys = [
    requestKey,
    ...(await Promise.all((input.legacyRequests ?? []).map(keyOf))),
  ];
  const headers = getRequest().headers;
  const refresh = headers.has(REFRESH_HEADER);

  if (!refresh) {
    const saved = await SavedResultRepository.getNewest(
      projectId,
      readKeys,
    ).catch((error: unknown) => {
      console.error("saved-result.read failed:", error);
      return null;
    });
    // shortcut: a saved payload is trusted as T; give a kind a schema if its result's shape changes.
    if (saved)
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see the shortcut above: saved payloads are trusted as T
      return withDate(saved.payload as T, saved.fetchedAt, {
        locationCode: saved.locationCode,
        locationName: saved.locationName,
      });
    // Opening a page never buys: with nothing saved, the page offers Run.
    if (headers.has(SAVED_ONLY_HEADER))
      throw new AppError("NOT_SAVED", `No saved ${input.kind} result`);
  }

  const startedAt = new Date().toISOString();
  const { result, market } = await watchReportedMarket(() =>
    refresh ? skipCacheWrittenBefore(startedAt, input.fetch) : input.fetch(),
  );
  const savedAt =
    "fetchedAt" in result && typeof result.fetchedAt === "string"
      ? result.fetchedAt
      : startedAt;
  const sent = sentMarket(input.market ?? input.request);
  const area = {
    locationCode: sent.locationCode,
    locationName: sent.locationName,
  };
  if (input.keep?.(result) === false) return withDate(result, savedAt, area);
  // The result is paid for and in hand: a failed write must not fail it.
  await SavedResultRepository.save({
    projectId,
    kind: input.kind,
    target: input.target,
    requestKey,
    payload: result,
    fetchedAt: savedAt,
    market: {
      ...sent,
      // Null when the result came from the cache, not a new DataForSEO call.
      reportedLocationCode: market?.locationCode ?? null,
      reportedLocationName: market?.locationName ?? null,
    },
  }).catch((error: unknown) => {
    console.error("saved-result.write failed:", error);
  });
  return withDate(result, savedAt, area);
}

/** The location and language a request named, when it named them. */
function sentMarket(request: object | string) {
  const read = (key: string): unknown =>
    typeof request === "object"
      ? Object.getOwnPropertyDescriptor(request, key)?.value
      : undefined;
  const code = read("locationCode");
  const name = read("locationName");
  const language = read("languageCode");
  return {
    locationCode: typeof code === "number" ? code : null,
    locationName: typeof name === "string" && name ? name : null,
    languageCode: typeof language === "string" && language ? language : null,
  };
}

/** Where a saved result is for; null for results that name no place. */
type SavedArea = { locationCode: number | null; locationName: string | null };

function withDate<T extends object>(
  result: T,
  savedAt: string,
  savedArea: SavedArea,
) {
  return { ...result, savedAt, savedArea };
}

/**
 * A server function handler whose result is saved: the request is its input,
 * the project's site and `source` (the connected property a result comes
 * from), the target its project's site.
 */
export function savedHandler<
  A extends {
    data: Record<string, unknown>;
    context: {
      projectId: string;
      organizationId: string;
      project: { domain: string | null };
    };
  },
  T extends object,
>(
  kind: string,
  handler: (args: A) => Promise<T>,
  keep?: (result: T) => boolean,
  source?: (projectId: string) => Promise<string | undefined>,
) {
  return async (args: A) =>
    savedResult({
      kind,
      context: args.context,
      target: args.context.project.domain ?? "",
      request: {
        ...args.data,
        domain: args.context.project.domain,
        source: await source?.(args.context.projectId),
      },
      fetch: () => handler(args),
      keep,
    });
}
