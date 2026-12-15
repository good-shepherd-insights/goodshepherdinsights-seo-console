import { sort } from "remeda";
import {
  cannibalization,
  decay,
  type DecayPattern,
} from "@/server/features/analyses/analysisMath";
import {
  against,
  ga4ByPage,
  GA,
  gscBy,
  gscQueryPages,
  NO_GA,
  NO_SC,
  pageKey,
  periods,
  SC,
  SC_LIMIT,
  source,
  span,
} from "@/server/features/analyses/analysisData";
import { num, pathOf } from "@/server/features/reports/blocks/format";
import type { AnalysisResult } from "@/shared/analyses";

// Pages losing traffic, Pages competing for the same search, and Google
// clicks vs website visits, from the saved history.

type Saved = { gsc: string | null; ga4: string | null };

const PATTERNS: Record<DecayPattern, string> = {
  demand_drop: "Shown less often",
  ranking_loss: "Lower position",
  ctr_loss: "Fewer clicks per view",
  mixed: "Mixed",
};
const SEVERITY = { severe: "Severe", moderate: "Moderate", mild: "Mild" };

export async function losingPages(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc) return { status: "no_history", message: NO_SC };
  const { current, previous } = periods(saved.gsc, 28);
  const [now, before] = await Promise.all([
    gscBy(projectId, "page", current),
    gscBy(projectId, "page", previous),
  ]);
  if (before.length === 0)
    return {
      status: "no_history",
      message:
        "The 28 days before the last saved month aren't saved yet, so there is nothing to compare with.",
    };
  const found = decay(now, before, { curDays: 28, prevDays: 28 });
  const byPage = source(`${SC}, by page`, current, previous);
  const count = (severity: string) =>
    found.rows.filter((row) => row.severity === severity).length;
  return {
    status: "ready",
    period: against(current, previous),
    tiles: [
      {
        label: "Losing pages",
        value: num(found.rows.length),
        detail: `${num(count("severe"))} severe`,
      },
      {
        label: "Clicks lost",
        value: num(
          Math.round(found.rows.reduce((s, r) => s + r.clicksLost, 0)),
        ),
        detail: "on those pages",
      },
    ],
    findings: [
      {
        source: byPage,
        text: found.rows.length
          ? `Pages with over 10% fewer clicks than the 28 days before: ${num(found.rows.length)} (${num(count("severe"))} severe, ${num(count("moderate"))} moderate, ${num(count("mild"))} mild).`
          : "No page with at least 5 clicks and 100 times shown before lost more than 10% of its clicks.",
      },
      ...found.rows.slice(0, 3).map((row) => ({
        source: byPage,
        text: `${pathOf(row.key)}: ${num(row.before.clicks)} to ${num(row.after.clicks)} clicks (−${num(row.lossPct)}%). ${PATTERNS[row.pattern]}${row.lowConfidence ? "; small enough to be noise" : ""}.`,
      })),
      ...(found.unobserved.length
        ? [
            {
              source: byPage,
              text: `Pages that had clicks before and have no saved rows now: ${num(found.unobserved.length)}. Check they still exist and are indexed.`,
            },
          ]
        : []),
    ],
    tables: [
      {
        title: "Pages losing traffic",
        columns: [
          { header: "Page" },
          { header: "Clicks before", right: true },
          { header: "Clicks now", right: true },
          { header: "Lost", right: true },
          { header: "How bad" },
          { header: "Likely why" },
        ],
        rows: found.rows
          .slice(0, 25)
          .map((row) => [
            pathOf(row.key),
            num(row.before.clicks),
            num(row.after.clicks),
            `${num(row.lossPct)}%`,
            `${SEVERITY[row.severity]}${row.lowConfidence ? " (could be noise)" : ""}`,
            PATTERNS[row.pattern],
          ]),
        empty: "No page is losing traffic.",
      },
    ],
    limits: [
      SC_LIMIT,
      "Pages with fewer than 5 clicks or 100 times shown before are left out. Severe is over half the clicks lost and at least 5 clicks.",
      "Likely why reads the page's own numbers: times shown down a quarter or more is less demand, position down a place or more is a ranking loss, clicks per view down a fifth is a click rate loss.",
    ],
  };
}

export async function competingPages(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc) return { status: "no_history", message: NO_SC };
  const { current } = periods(saved.gsc, 28);
  const leads = cannibalization(await gscQueryPages(projectId, current));
  const real = leads.filter((lead) => !lead.likelySitelinks);
  const bySearchPage = source(`${SC}, by search and page`, current);
  return {
    status: "ready",
    period: span(current),
    tiles: [
      {
        label: "Searches split",
        value: num(real.length),
        detail: "between two or more pages",
      },
    ],
    findings: [
      {
        source: bySearchPage,
        text: real.length
          ? `Searches that show more than one of your pages, each with at least a tenth of the times shown: ${num(real.length)}.`
          : "No search splits its times shown between your pages.",
      },
      ...real.slice(0, 3).map((lead) => ({
        source: bySearchPage,
        text: `"${lead.query}": ${lead.pages.map((page) => `${pathOf(page.page)} ${num(page.share * 100)}%`).join(", ")} of ${num(lead.impressions)} times shown.`,
      })),
      ...(leads.length > real.length
        ? [
            {
              source: bySearchPage,
              text: `Searches showing two or more of your pages near position 1, which is usually Google's sitelinks, not competition: ${num(leads.length - real.length)}.`,
            },
          ]
        : []),
    ],
    tables: [
      {
        title: "Pages competing for the same search",
        columns: [
          { header: "Search" },
          { header: "Pages and their share" },
          { header: "Times shown", right: true },
          { header: "Clicks", right: true },
        ],
        rows: real
          .slice(0, 25)
          .map((lead) => [
            lead.query,
            lead.pages
              .map((page) => `${pathOf(page.page)} ${num(page.share * 100)}%`)
              .join(", "),
            num(lead.impressions),
            num(lead.clicks),
          ]),
        empty: "No search is split between your pages.",
      },
    ],
    limits: [
      SC_LIMIT,
      "A split is a lead to check, not proof the pages compete: an even split over many times shown is the strongest sign.",
    ],
  };
}

export async function clicksVsVisits(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc || !saved.ga4)
    return { status: "no_history", message: !saved.gsc ? NO_SC : NO_GA };
  // Both sources over the same days: up to the earlier last saved day.
  const { current } = periods(
    saved.gsc < saved.ga4 ? saved.gsc : saved.ga4,
    28,
  );
  const [clicks, visits] = await Promise.all([
    gscBy(projectId, "page", current),
    ga4ByPage(projectId, current),
  ]);
  const visitsByKey = new Map<string, number>();
  for (const row of visits)
    visitsByKey.set(
      pageKey(row.key),
      (visitsByKey.get(pageKey(row.key)) ?? 0) + row.sessions,
    );
  // Search Console can list one page under http and https, or www and bare.
  const pages = new Map<string, { page: string; clicks: number }>();
  for (const row of clicks) {
    const key = pageKey(row.key);
    const entry = pages.get(key);
    if (entry) entry.clicks += row.clicks;
    else pages.set(key, { page: row.key, clicks: row.clicks });
  }
  const compared = [...pages].map(([key, entry]) => ({
    ...entry,
    visits: visitsByKey.get(key) ?? 0,
  }));
  const flagged = sort(
    compared.filter((row) => row.clicks >= 10 && row.visits < row.clicks / 2),
    (a, b) => b.clicks - a.clicks,
  );
  const none = flagged.filter((row) => row.visits === 0).length;
  const totalClicks = compared.reduce((s, r) => s + r.clicks, 0);
  const totalVisits = visits.reduce((s, r) => s + r.sessions, 0);
  const both = `${SC}, by page, and ${GA}, organic search visits by landing page`;
  return {
    status: "ready",
    period: span(current),
    tiles: [
      {
        label: "Google clicks",
        value: num(totalClicks),
        detail: "Search Console",
      },
      {
        label: "Visits",
        value: num(totalVisits),
        detail: "organic search, Google Analytics",
      },
    ],
    findings: [
      {
        source: source(both, current),
        text: `${num(totalClicks)} Google clicks and ${num(totalVisits)} organic search visits in the same days.`,
      },
      {
        source: source(both, current),
        text: flagged.length
          ? `Pages with at least 10 clicks and no visits recorded: ${num(none)}. With under half a visit per click: ${num(flagged.length - none)}. Check the Google Analytics tag and consent banner on them.`
          : "Every page with at least 10 clicks has at least half a visit per click.",
      },
    ],
    tables: [
      {
        title: "Pages where clicks don't arrive as visits",
        columns: [
          { header: "Page" },
          { header: "Google clicks", right: true },
          { header: "Visits", right: true },
          { header: "Visits per click", right: true },
        ],
        rows: flagged
          .slice(0, 25)
          .map((row) => [
            pathOf(row.page),
            num(row.clicks),
            num(row.visits),
            num(row.visits / row.clicks, 2),
          ]),
        empty: "None.",
      },
    ],
    limits: [
      SC_LIMIT,
      "A click is not a visit: consent banners, ad blockers, redirects and pages without the tag lose visits, and one click can start more than one visit.",
      "Visits count organic search from every search engine, not only Google. Pages are matched on host and path, ignoring www, the query string and a trailing slash.",
    ],
  };
}
