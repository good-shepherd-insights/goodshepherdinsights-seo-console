import { sort } from "remeda";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { BingReconnectError } from "./bingOAuth";

/**
 * Read-only Bing Webmaster Tools JSON API calls, ported from the burns MCP
 * server (lib/bing.mjs) with an OAuth bearer token in place of the API key,
 * as Microsoft's OAuth page shows (Authorization: Bearer, www.bing.com host).
 * Every method answers `{ d: ... }`.
 */

const BING_API = "https://www.bing.com/webmaster/api.svc/json/";
const API_TIMEOUT_MS = 30_000;
const WINDOW_DAYS = 28;

async function call(token: string, method: string, query: object = {}) {
  let response: Response;
  try {
    response = await fetch(
      `${BING_API}${method}?${new URLSearchParams({ ...query })}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(API_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `Bing request failed`, {
      cause: String(error),
    });
  }
  // Errors are rebuilt without the request URL or token.
  if (response.status === 401 || response.status === 403) {
    throw new BingReconnectError(`Bing refused ${method} (${response.status})`);
  }
  if (response.status === 429) throw new AppError("RATE_LIMITED");
  if (!response.ok) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      `Bing ${method} failed (${response.status})`,
    );
  }
  const body = z.object({ d: z.unknown() }).parse(await response.json());
  return body.d ?? [];
}

const sitesSchema = z.array(
  z.object({ Url: z.string(), IsVerified: z.boolean().optional() }),
);
const dailySchema = z.array(
  z.object({
    Date: z.string(),
    Clicks: z.number().optional(),
    Impressions: z.number().optional(),
  }),
);
const rowsSchema = z.array(
  z.object({
    Query: z.string(),
    Date: z.string(),
    Clicks: z.number().optional(),
    Impressions: z.number().optional(),
    AvgImpressionPosition: z.number().optional(),
  }),
);
const crawlSchema = z.array(
  z.object({ Url: z.string(), Issues: z.union([z.number(), z.string()]) }),
);

const pacificDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
});

/** "/Date(1316156400000-0700)/" to a Pacific YYYY-MM-DD (Bing reports on
 *  Pacific time). */
function bingDate(value: string): string | null {
  const match = /\/Date\((-?\d+)/.exec(value);
  return match ? pacificDay.format(new Date(Number(match[1]))) : null;
}

function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

type BingWindow = { startDate: string; endDate: string };

export async function bingListSites(token: string) {
  const sites = sitesSchema
    .parse(await call(token, "GetUserSites"))
    .map((site) => ({ siteUrl: site.Url, verified: site.IsVerified === true }));
  return sort(sites, (a, b) => a.siteUrl.localeCompare(b.siteUrl));
}

/**
 * Site totals for 28 days. Bing lags a few days, so the window ends at its
 * latest day of data, not yesterday. These totals cover all Bing verticals.
 */
export async function bingSiteSummary(token: string, siteUrl: string) {
  const days = dailySchema
    .parse(await call(token, "GetRankAndTrafficStats", { siteUrl }))
    .map((row) => ({ ...row, day: bingDate(row.Date) }));
  const latest = days.reduce<string | null>(
    (max, row) => (row.day && (!max || row.day > max) ? row.day : max),
    null,
  );
  const endDate = latest ?? addDays(pacificDay.format(new Date()), -1);
  const window = { startDate: addDays(endDate, 1 - WINDOW_DAYS), endDate };
  let clicks = 0;
  let impressions = 0;
  for (const row of days) {
    if (!row.day || row.day < window.startDate || row.day > endDate) continue;
    clicks += row.Clicks ?? 0;
    impressions += row.Impressions ?? 0;
  }
  return { window, hasData: latest !== null, clicks, impressions };
}

/** Top query or page rows: Bing's rows are weekly, so a week counts when its
 *  date falls inside the window. Positions are impression-weighted. */
async function topRows(
  token: string,
  method: "GetQueryStats" | "GetPageStats",
  siteUrl: string,
  window: BingWindow,
) {
  const groups = new Map<
    string,
    {
      key: string;
      clicks: number;
      impressions: number;
      weighted: number;
      weight: number;
    }
  >();
  for (const row of rowsSchema.parse(await call(token, method, { siteUrl }))) {
    const day = bingDate(row.Date);
    if (!day || day < window.startDate || day > window.endDate) continue;
    const group = groups.get(row.Query) ?? {
      key: row.Query,
      clicks: 0,
      impressions: 0,
      weighted: 0,
      weight: 0,
    };
    const impressions = row.Impressions ?? 0;
    group.clicks += row.Clicks ?? 0;
    group.impressions += impressions;
    if (row.AvgImpressionPosition && row.AvgImpressionPosition > 0) {
      group.weighted += row.AvgImpressionPosition * impressions;
      group.weight += impressions;
    }
    groups.set(row.Query, group);
  }
  const rows = [...groups.values()].map((group) => ({
    key: group.key,
    clicks: group.clicks,
    impressions: group.impressions,
    position: group.weight ? group.weighted / group.weight : null,
  }));
  return sort(
    rows,
    (a, b) => b.clicks - a.clicks || b.impressions - a.impressions,
  ).slice(0, 50);
}

export const bingTopQueries = (
  token: string,
  siteUrl: string,
  window: BingWindow,
) => topRows(token, "GetQueryStats", siteUrl, window);
export const bingTopPages = (
  token: string,
  siteUrl: string,
  window: BingWindow,
) => topRows(token, "GetPageStats", siteUrl, window);

// CrawlIssues flags (Microsoft.Bing.Webmaster.Api CrawlIssues enum).
const CRAWL_ISSUES: Array<[number, string]> = [
  [32, "Contains malware"],
  [64, "Important page blocked by robots.txt"],
  [8, "Server error (5xx)"],
  [128, "DNS error"],
  [256, "Timed out"],
  [4, "Not found or blocked (4xx)"],
  [16, "Blocked by robots.txt"],
  [2, "Temporary redirect (302)"],
  [1, "Permanent redirect (301)"],
];

/** Pages per crawl problem, worst problems first. */
export async function bingCrawlIssues(token: string, siteUrl: string) {
  const counts = new Map<string, number>();
  for (const row of crawlSchema.parse(
    await call(token, "GetCrawlIssues", { siteUrl }),
  )) {
    // The JSON API sends the flags as a number; the XML one as names.
    const flags = Number(row.Issues);
    const names = Number.isFinite(flags)
      ? CRAWL_ISSUES.filter(([bit]) => flags & bit).map(([, name]) => name)
      : String(row.Issues)
          .split(/[\s,]+/)
          .filter(Boolean);
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const order = CRAWL_ISSUES.map(([, name]) => name);
  const rank = (problem: string) => order.indexOf(problem) + 1 || 99;
  return sort(
    [...counts].map(([problem, pages]) => ({ problem, pages })),
    (a, b) => rank(a.problem) - rank(b.problem) || b.pages - a.pages,
  );
}
