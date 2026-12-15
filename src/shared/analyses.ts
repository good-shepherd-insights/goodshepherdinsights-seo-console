import { z } from "zod";

/*
 * Ready-made analyses: each one is computed from the Search Console and
 * Google Analytics history the app saves every day (gsc_daily, ga4_daily),
 * never from a new Google read, so it is free and runs only on Read now.
 * The dashboard card and the report block show the same result.
 */

type Need = "gsc" | "ga4";
type Check = { name: string; how: string };

export const ANALYSES = {
  traffic_drop: {
    name: "Why traffic dropped",
    category: "Traffic",
    answers:
      "What changed, when it started, and which pages and searches lost clicks.",
    days: "last 28 days against the 28 days before",
    needs: ["gsc"],
    checks: [
      {
        name: "Clicks change",
        how: "How much your Google clicks went up or down",
      },
      { name: "When it changed", how: "The day the drop started" },
      {
        name: "Pages that lost clicks",
        how: "Which pages Google sends fewer people to",
      },
      {
        name: "Searches that lost clicks",
        how: "Which searches stopped sending people",
      },
    ],
  },
  weekly: {
    name: "Weekly report",
    category: "Traffic",
    answers:
      "How last week went: Google clicks, visits and key events against the week before.",
    days: "last 7 days against the 7 days before",
    needs: ["gsc", "ga4"],
    checks: [
      { name: "Google clicks", how: "Clicks and times shown, week on week" },
      {
        name: "Visits and key events",
        how: "Organic search visits and key events in Google Analytics",
      },
      {
        name: "Biggest moves",
        how: "The search and the page that gained or lost the most clicks",
      },
    ],
  },
  losing_pages: {
    name: "Pages losing traffic",
    category: "Content",
    answers: "Which pages get fewer Google clicks than they used to.",
    days: "last 28 days against the 28 days before",
    needs: ["gsc"],
    checks: [
      {
        name: "Clicks lost per page",
        how: "Each page's clicks against the 28 days before",
      },
      {
        name: "Why it fell",
        how: "Lower position, fewer times shown, or fewer clicks per view",
      },
    ],
  },
  competing_pages: {
    name: "Pages competing for the same search",
    category: "Content",
    answers:
      "Where two of your pages show up for one search and split the clicks.",
    days: "last 28 days",
    needs: ["gsc"],
    checks: [
      {
        name: "Searches with more than one page",
        how: "Each page with at least a tenth of the times shown",
      },
      {
        name: "How evenly they split",
        how: "An even split is a stronger sign the pages compete",
      },
    ],
  },
  sudden_changes: {
    name: "Sudden changes",
    category: "Traffic",
    answers: "Days when clicks or visits jumped or fell far more than usual.",
    days: "last 90 days",
    needs: ["gsc", "ga4"],
    checks: [
      {
        name: "Google clicks by day",
        how: "Steps in daily clicks over the last 90 days",
      },
      {
        name: "Visits by day",
        how: "Steps in daily organic search visits over the last 90 days",
      },
    ],
  },
  lost_searches: {
    name: "Searches you stopped getting clicks from",
    category: "Traffic",
    answers: "Searches that used to send clicks and now send none.",
    days: "last 28 days against the 28 days before",
    needs: ["gsc"],
    checks: [
      {
        name: "Still shown, no clicks",
        how: "Searches you still appear for that send no clicks now",
      },
      {
        name: "No longer seen",
        how: "Searches with clicks before and no saved rows now",
      },
    ],
  },
  clicks_vs_visits: {
    name: "Google clicks vs website visits",
    category: "Compare",
    answers:
      "Whether the clicks Search Console counts arrive as visits in Google Analytics, page by page.",
    days: "last 28 days",
    needs: ["gsc", "ga4"],
    checks: [
      {
        name: "Clicks without visits",
        how: "Pages with Google clicks and no visits recorded",
      },
      {
        name: "Far fewer visits than clicks",
        how: "Pages with under half a visit per click",
      },
    ],
  },
} as const satisfies Record<
  string,
  {
    name: string;
    category: "Traffic" | "Content" | "Compare";
    answers: string;
    /** The saved days it reads, after "What it will check". */
    days: string;
    needs: readonly Need[];
    checks: readonly Check[];
  }
>;

export type AnalysisId = keyof typeof ANALYSES;
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the keys of ANALYSES, which is const
const ANALYSIS_IDS = Object.keys(ANALYSES) as [AnalysisId, ...AnalysisId[]];
export const analysisIdSchema = z.enum(ANALYSIS_IDS);

export const ANALYSIS_CATEGORIES = ["Traffic", "Content", "Compare"] as const;

/** The report block type that shows an analysis. */
export const analysisBlockType = (id: AnalysisId) => `analysis_${id}` as const;

export type AnalysisTable = {
  title: string;
  columns: { header: string; right?: boolean }[];
  rows: string[][];
  /** Said in place of rows when there are none. */
  empty: string;
};

export type AnalysisResult =
  | {
      status: "no_history";
      /** Which saved history is missing, in plain words. */
      message: string;
    }
  | {
      status: "ready";
      /** The days read, e.g. "Nov 1 to Nov 28, 2026 against the 28 days before". */
      period: string;
      tiles: { label: string; value: string; detail: string }[];
      /** Each finding names the saved data behind it. */
      findings: { text: string; source: string }[];
      tables: AnalysisTable[];
      /** What the stored data can't tell, said once. */
      limits: string[];
    };
