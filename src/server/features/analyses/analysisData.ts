import { HistoryReadRepository } from "@/server/features/history/HistoryReadRepository";
import type { KeyRow } from "@/server/features/analyses/analysisMath";
import { day, fullDay, num } from "@/server/features/reports/blocks/format";
import { PRODUCT_NAME } from "@/shared/branding";

// Reads of the saved Google history for the analyses, and the words they
// share. Nothing here calls Google.

// shortcut: one read per period keeps at most this many pages or searches, most clicks first; page through if a site outgrows it.
const ROW_LIMIT = 50_000;

/** Clicks a search needs before to count as lost. */
export const LOST_MIN_CLICKS = 3;

type Range = { from: string; to: string };

const shift = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The `days` days ending on `to`, and the same number of days before them. */
export function periods(to: string, days: number) {
  const current = { from: shift(to, -(days - 1)), to };
  const previous = {
    from: shift(current.from, -days),
    to: shift(current.from, -1),
  };
  return { current, previous };
}

export const span = (range: Range) =>
  `${day(range.from)} to ${fullDay(range.to)}`;
export const against = (current: Range, previous: Range) =>
  `${span(current)} against ${span(previous)}`;

export const SC = "Search Console history";
export const GA = "Google Analytics history";
export const source = (data: string, current: Range, previous?: Range) =>
  `${data}, ${previous ? against(current, previous) : span(current)}`;

export const SC_LIMIT = `Search Console history is saved in ${PRODUCT_NAME} by page and search. Google leaves rare searches out of those rows, so totals here run lower than the totals in Search Console.`;
export const RECENT_LIMIT =
  "The last 3 saved days can still change: Google revises them, and the daily sync saves them again.";
export const NO_SC =
  "No Search Console rows are saved for this site yet. History is saved once a day after Search Console is connected.";
export const NO_GA =
  "No Google Analytics rows are saved for this site yet. History is saved once a day after Google Analytics is connected.";

const signed = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${num(Math.abs(value))}`;
export const percentWord = (now: number, before: number) =>
  before > 0
    ? `${signed(Math.round((100 * (now - before)) / before))}%`
    : "new";

export const lastSavedDays = HistoryReadRepository.lastSavedDays;

/** Search Console totals per page or search over a range. */
export async function gscBy(
  projectId: string,
  groupBy: "page" | "query",
  range: Range,
): Promise<KeyRow[]> {
  const rows = await HistoryReadRepository.searchConsoleTotals({
    projectId,
    startDate: range.from,
    endDate: range.to,
    groupBy,
    limit: ROW_LIMIT,
  });
  return rows.map((row) => ({
    key: row.key,
    clicks: row.clicks,
    impressions: row.impressions,
    position: row.impressions
      ? row.positionTimesImpressions / row.impressions
      : null,
  }));
}

export async function gscQueryPages(projectId: string, range: Range) {
  const rows = await HistoryReadRepository.searchConsoleQueryPages({
    projectId,
    startDate: range.from,
    endDate: range.to,
    limit: ROW_LIMIT,
  });
  return rows.map((row) => ({
    query: row.query,
    page: row.page,
    clicks: row.clicks,
    impressions: row.impressions,
    position: row.impressions
      ? row.positionTimesImpressions / row.impressions
      : null,
  }));
}

export async function ga4ByPage(projectId: string, range: Range) {
  return HistoryReadRepository.analyticsTotals({
    projectId,
    startDate: range.from,
    endDate: range.to,
    groupBy: "landingPage",
    limit: ROW_LIMIT,
  });
}

/**
 * One value per day over `days` days ending on `to`. Days before the first
 * saved day are left out; a later day with no row counts as 0.
 */
export async function dailySeries(
  projectId: string,
  sourceName: "gsc" | "ga4",
  to: string,
  days: number,
) {
  const range = {
    startDate: shift(to, -(days - 1)),
    endDate: to,
    projectId,
    limit: days,
  };
  const rows =
    sourceName === "gsc"
      ? (
          await HistoryReadRepository.searchConsoleTotals({
            ...range,
            groupBy: "date",
          })
        ).map((row) => ({
          key: row.key,
          value: row.clicks,
          extra: row.impressions,
        }))
      : (
          await HistoryReadRepository.analyticsTotals({
            ...range,
            groupBy: "date",
          })
        ).map((row) => ({
          key: row.key,
          value: row.sessions,
          extra: row.keyEvents,
        }));
  const byDay = new Map(rows.map((row) => [row.key, row]));
  const dates: string[] = [];
  for (let date = rows[0]?.key; date && date <= to; date = shift(date, 1))
    dates.push(date);
  return {
    dates,
    values: dates.map((date) => byDay.get(date)?.value ?? 0),
    extras: dates.map((date) => byDay.get(date)?.extra ?? 0),
  };
}

/** Sum of a series' values (and extras) within a range. */
export function totalIn(
  series: { dates: string[]; values: number[]; extras: number[] },
  range: Range,
) {
  let value = 0;
  let extra = 0;
  let days = 0;
  series.dates.forEach((date, i) => {
    if (date < range.from || date > range.to) return;
    value += series.values[i];
    extra += series.extras[i];
    days += 1;
  });
  return { value, extra, days };
}

/** Host and path, without scheme, www, query or a trailing slash. */
export function pageKey(url: string) {
  const bare = url.replace(/^https?:\/\//i, "").split(/[?#]/)[0];
  const slash = bare.indexOf("/");
  const host = (slash < 0 ? bare : bare.slice(0, slash))
    .toLowerCase()
    .replace(/^www\./, "");
  const path = slash < 0 ? "" : bare.slice(slash).replace(/\/+$/, "");
  return `${host}${path}`;
}
