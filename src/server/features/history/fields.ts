// Shared by the history writers in this folder: each turns one fetched
// result into rows of its history table (src/db/history*.schema.ts). They run
// from the shared DataForSEO client (client.ts) and the Google services, so
// every fetch is kept whoever made it (app, SAM, agents or jobs).

export type Market = { locationCode: number; languageCode: string };

export const now = () => new Date().toISOString();

export function read(source: unknown, ...path: string[]): unknown {
  let value = source;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return undefined;
    value = Object.getOwnPropertyDescriptor(value, key)?.value;
  }
  return value;
}

export const num = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export const int = (value: unknown) => {
  const n = num(value);
  return n === null ? null : Math.round(n);
};

export const str = (value: unknown) =>
  typeof value === "string" && value !== "" ? value : null;

export const bool = (value: unknown) =>
  typeof value === "boolean" ? value : null;

/** A list kept in one column, one entry per line; null when empty. */
export const lines = (values: (string | null | undefined)[]) => {
  const kept = [...new Set(values.filter((value) => !!value))];
  return kept.length > 0 ? kept.join("\n") : null;
};

/**
 * When DataForSEO produced a task's result ("2026-12-12 14:03:11 +00:00"),
 * as ISO. Reading the same task again then gives the same captured_at, so
 * its rows are not kept twice. Falls back to now.
 */
export function resultTime(result: unknown) {
  const raw = str(read(result, "datetime"));
  const time = raw ? Date.parse(raw.replace(" ", "T").replace(" ", "")) : NaN;
  return Number.isNaN(time) ? now() : new Date(time).toISOString();
}
