import { AsyncLocalStorage } from "node:async_hooks";
import type { DataforseoResponseLike } from "@/server/lib/dataforseo/envelope";

/** The location DataForSEO says it answered for. */
type ReportedMarket = {
  locationCode: number | null;
  locationName: string | null;
};

const watching = new AsyncLocalStorage<{ market: ReportedMarket | null }>();

/**
 * Runs `fetch`, noting the location of the first DataForSEO task it gets back.
 * The result's `location_code` is what DataForSEO used; `data.location_name`
 * is its echo of a named area (absent when the request sent a code).
 */
export async function watchReportedMarket<T>(
  fetch: () => Promise<T>,
): Promise<{ result: T; market: ReportedMarket | null }> {
  const store: { market: ReportedMarket | null } = { market: null };
  const result = await watching.run(store, fetch);
  return { result, market: store.market };
}

/** Called with every parsed DataForSEO response. */
export function noteReportedMarket(
  response: DataforseoResponseLike<{ [key: string]: unknown }>,
) {
  const store = watching.getStore();
  if (!store || store.market) return;
  for (const task of response.tasks ?? []) {
    const result: unknown = Array.isArray(task.result)
      ? task.result[0]
      : undefined;
    const resultCode = field(result, "location_code");
    const data = task.data;
    const locationCode =
      typeof resultCode === "number"
        ? resultCode
        : numberOrNull(field(data, "location_code"));
    const locationName = stringOrNull(field(data, "location_name"));
    if (locationCode !== null || locationName !== null) {
      store.market = { locationCode, locationName };
      return;
    }
  }
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object"
    ? Reflect.get(value, key)
    : undefined;
}

function numberOrNull(value: unknown) {
  return typeof value === "number" ? value : null;
}

function stringOrNull(value: unknown) {
  return typeof value === "string" && value ? value : null;
}
