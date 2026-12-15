/* eslint-disable max-lines -- the one block catalog shared by the editor and the renderer */
import { z } from "zod";

/*
 * Report blocks: the only pieces a report template is made of. A template is
 * an ordered list of blocks; each block names its type and its settings, and
 * the server fills it from the project's stored results. SAM writes only the
 * words of the text blocks marked `sam` and never HTML.
 *
 * Header, Title and Footer are fixed parts of every report and are not in the
 * list. Groups follow the Report blocks sheets.
 */

export const REPORT_BLOCK_GROUPS = [
  "Shared",
  "Text",
  "Layout",
  "Chart kit",
  "Rank tracking",
  "Google Maps (Local SEO)",
  "Search Console and Google Analytics",
  "Keyword research and Google results",
  "Backlinks",
  "Site audit and speed",
  "Competitors and Domain overview",
  "AI visibility",
  "Action Plan",
  "Tracked businesses",
  "More data",
] as const;
type ReportBlockGroup = (typeof REPORT_BLOCK_GROUPS)[number];

/** Where a block's words or numbers come from, as the editor labels it. */
type ReportBlockFill = "data" | "sam" | "typed" | "mixed" | "layout";

/** The tool a data block reads, named the way the app names it. */
export const REPORT_SOURCES = {
  rank: "Rank tracking",
  local: "Google Maps (Local SEO)",
  gsc: "Search Console",
  ga4: "Google Analytics",
  backlinks: "Backlinks",
  audit: "Site audit",
  ai: "AI visibility",
  plan: "Action Plan",
  keywords: "Keyword research",
  competitors: "Domain overview",
  context: "Context",
  reviews: "Google reviews",
  web: "Web research",
} as const;
type ReportSource = keyof typeof REPORT_SOURCES;

type BlockDef = {
  label: string;
  hint: string;
  group: ReportBlockGroup;
  fill: ReportBlockFill;
  source?: ReportSource;
  /** SAM fills `text` (or `items`) from the prompt when the report is made. */
  sam?: "text" | "list" | "recommendations";
  /** Settings the editor shows for this block. */
  settings?: readonly ReportBlockSetting[];
  /** KPI tiles a "which tiles" setting picks from. */
  tiles?: readonly { key: string; label: string }[];
};

type ReportBlockSetting =
  | "run"
  | "compare"
  | "device"
  | "tiles"
  | "competitors"
  | "limit"
  | "keyword"
  | "appendix"
  | "chart"
  | "metric"
  | "columns"
  | "size"
  | "weight"
  | "style"
  | "title"
  | "subtitle"
  | "text"
  | "items"
  | "terms"
  | "prompt"
  | "author"
  | "name"
  | "source";

const RANK_TILES = [
  { key: "page1", label: "On page 1" },
  { key: "top3", label: "In the top 3" },
  { key: "average", label: "Average position" },
  { key: "up", label: "Moved up" },
  { key: "down", label: "Moved down" },
  { key: "missing", label: "Not in top 100" },
] as const;

const DATA = ["run", "compare", "title"] as const;

export const REPORT_BLOCKS = {
  // ── Shared ──────────────────────────────────────────────────────────────
  heading: {
    label: "Section heading",
    hint: "Above any block",
    group: "Shared",
    fill: "typed",
    sam: "text",
    settings: ["title", "subtitle", "prompt"],
  },
  sam_text: {
    label: "Text by SAM",
    hint: "Summary, findings, next steps",
    group: "Shared",
    fill: "sam",
    sam: "text",
    settings: ["prompt"],
  },
  notes: {
    label: "Notes",
    hint: "Your own words, the same every time",
    group: "Shared",
    fill: "typed",
    settings: ["text"],
  },
  kpi: {
    label: "KPI tile",
    hint: "One number from any tool",
    group: "Shared",
    fill: "data",
    settings: ["source", "run", "compare", "tiles"],
  },
  legend: {
    label: "Status legend",
    hint: "Under any block with status dots",
    group: "Shared",
    fill: "layout",
  },
  // ── Text ────────────────────────────────────────────────────────────────
  cover: {
    label: "Cover page",
    hint: "From data · You type it",
    group: "Text",
    fill: "mixed",
    settings: ["text"],
  },
  toc: {
    label: "Table of contents",
    hint: "From the section headings",
    group: "Text",
    fill: "data",
  },
  subheading: {
    label: "Section heading and subheading",
    hint: "Numbered, you type it or SAM writes it",
    group: "Text",
    fill: "typed",
    sam: "text",
    settings: ["title", "subtitle", "prompt"],
  },
  summary: {
    label: "Executive summary",
    hint: "SAM writes it, with key numbers",
    group: "Text",
    fill: "mixed",
    sam: "text",
    settings: ["prompt"],
  },
  takeaway: {
    label: "Key takeaway",
    hint: "One sentence by SAM",
    group: "Text",
    fill: "sam",
    sam: "text",
    settings: ["prompt"],
  },
  paragraph: {
    label: "Paragraph",
    hint: "SAM writes it, or you type it",
    group: "Text",
    fill: "sam",
    sam: "text",
    settings: ["text", "prompt"],
  },
  list: {
    label: "Bulleted and numbered lists",
    hint: "SAM writes it, or you type it",
    group: "Text",
    fill: "sam",
    sam: "list",
    settings: ["style", "items", "prompt"],
  },
  quote: {
    label: "Quote or testimonial",
    hint: "From a Google review, or typed",
    group: "Text",
    fill: "data",
    source: "reviews",
    settings: ["text", "author"],
  },
  recommendations: {
    label: "Recommendation with priority",
    hint: "SAM writes it, from the Action Plan",
    group: "Text",
    fill: "mixed",
    source: "plan",
    sam: "recommendations",
    settings: ["title", "prompt", "limit"],
  },
  note: {
    label: "Note",
    hint: "Flat grey panel",
    group: "Text",
    fill: "typed",
    sam: "text",
    settings: ["text", "prompt"],
  },
  figure_text: {
    label: "Text beside a figure",
    hint: "SAM text next to a data block",
    group: "Text",
    fill: "mixed",
    sam: "text",
    settings: ["title", "prompt"],
  },
  glossary: {
    label: "Glossary",
    hint: "Only terms used in the report",
    group: "Text",
    fill: "typed",
    settings: ["terms"],
  },
  methods: {
    label: "Methods and sources",
    hint: "One line per data block",
    group: "Text",
    fill: "data",
    settings: ["title"],
  },
  page_break: {
    label: "Page break",
    hint: "Next block starts a new page",
    group: "Text",
    fill: "layout",
  },
  sign_off: {
    label: "Sign-off with contact",
    hint: "You type it",
    group: "Text",
    fill: "typed",
    settings: ["text", "name"],
  },
  // ── Layout ──────────────────────────────────────────────────────────────
  columns: {
    label: "Columns",
    hint: "Two or three blocks side by side",
    group: "Layout",
    fill: "layout",
    settings: ["columns"],
  },
  grid: {
    label: "Grid",
    hint: "One block repeated per keyword",
    group: "Layout",
    fill: "layout",
    settings: ["limit"],
  },
  spacer: {
    label: "Spacer",
    hint: "Small, medium, large",
    group: "Layout",
    fill: "layout",
    settings: ["size"],
  },
  divider: {
    label: "Divider",
    hint: "Hairline or section rule",
    group: "Layout",
    fill: "layout",
    settings: ["weight"],
  },
  image: {
    label: "Image or screenshot",
    hint: "With caption and source",
    group: "Layout",
    fill: "data",
    settings: ["title", "text"],
  },
  branding: {
    label: "Client branding",
    hint: "Client’s logo and color",
    group: "Layout",
    fill: "data",
    source: "context",
  },
  appendix: {
    label: "Appendix",
    hint: "Long lists after the main report",
    group: "Layout",
    fill: "layout",
  },
  // ── Chart kit ───────────────────────────────────────────────────────────
  chart: {
    label: "Chart",
    hint: "Line, columns, bars, stacked, share, heatmap and more",
    group: "Chart kit",
    fill: "data",
    settings: ["chart", "metric", "title", "competitors", "device"],
  },
  // ── Rank tracking ───────────────────────────────────────────────────────
  rank_kpis: {
    label: "KPI tiles",
    hint: "Rank tracking · then vs now",
    group: "Rank tracking",
    fill: "data",
    source: "rank",
    settings: [...DATA, "device", "tiles"],
    tiles: RANK_TILES,
  },
  rank_bands: {
    label: "Position bands",
    hint: "Then vs now, stacked bars",
    group: "Rank tracking",
    fill: "data",
    source: "rank",
    settings: [...DATA, "device"],
  },
  rank_trend: {
    label: "Trend line",
    hint: "Average position over time",
    group: "Rank tracking",
    fill: "data",
    source: "rank",
    settings: ["title", "device", "limit"],
  },
  rank_table: {
    label: "Keyword table",
    hint: "Every keyword",
    group: "Rank tracking",
    fill: "data",
    source: "rank",
    settings: [...DATA, "device", "limit", "appendix"],
  },
  rank_movers: {
    label: "Biggest movers",
    hint: "Up and down",
    group: "Rank tracking",
    fill: "data",
    source: "rank",
    settings: [...DATA, "device", "limit"],
  },
  // ── Google Maps ─────────────────────────────────────────────────────────
  local_grid: {
    label: "Rank grid",
    hint: "Map grid with legend",
    group: "Google Maps (Local SEO)",
    fill: "data",
    source: "local",
    settings: ["title", "keyword"],
  },
  local_kpis: {
    label: "KPI tiles",
    hint: "Per keyword, then vs now",
    group: "Google Maps (Local SEO)",
    fill: "data",
    source: "local",
    settings: [...DATA, "keyword", "tiles"],
    tiles: [
      { key: "average", label: "Average rank" },
      { key: "top3", label: "In the top 3" },
      { key: "found", label: "Found" },
    ],
  },
  local_table: {
    label: "Keyword table",
    hint: "Every tracked keyword",
    group: "Google Maps (Local SEO)",
    fill: "data",
    source: "local",
    settings: ["title", "limit"],
  },
  local_competitors: {
    label: "Who shows up instead",
    hint: "Businesses in the Maps results",
    group: "Google Maps (Local SEO)",
    fill: "data",
    source: "local",
    settings: ["title", "keyword", "limit"],
  },
  // ── Search Console and Google Analytics ─────────────────────────────────
  gsc_kpis: {
    label: "KPI tiles",
    hint: "Search Console, then vs now",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title", "tiles"],
    tiles: [
      { key: "clicks", label: "Clicks" },
      { key: "impressions", label: "Impressions" },
      { key: "ctr", label: "Click rate" },
      { key: "position", label: "Average position" },
    ],
  },
  gsc_trend: {
    label: "Trend line",
    hint: "Daily clicks",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  gsc_queries: {
    label: "Top searches",
    hint: "Table",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title", "limit", "appendix"],
  },
  gsc_striking: {
    label: "Close to page 1",
    hint: "Striking distance table",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title", "limit"],
  },
  // Ready-made analyses (src/shared/analyses.ts), from saved daily history.
  analysis_traffic_drop: {
    label: "Why traffic dropped",
    hint: "What changed, when, and what lost clicks",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_weekly: {
    label: "Weekly report",
    hint: "Last week against the week before",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_losing_pages: {
    label: "Pages losing traffic",
    hint: "Pages with fewer clicks than before",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_competing_pages: {
    label: "Pages competing for the same search",
    hint: "Searches split between pages",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_sudden_changes: {
    label: "Sudden changes",
    hint: "Days clicks or visits stepped",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_lost_searches: {
    label: "Searches you stopped getting clicks from",
    hint: "Searches now sending none",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "gsc",
    settings: ["title"],
  },
  analysis_clicks_vs_visits: {
    label: "Google clicks vs website visits",
    hint: "Clicks against visits, page by page",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "ga4",
    settings: ["title"],
  },
  ga4_kpis: {
    label: "KPI tiles",
    hint: "Google Analytics",
    group: "Search Console and Google Analytics",
    fill: "data",
    source: "ga4",
    settings: ["title", "tiles"],
    tiles: [
      { key: "sessions", label: "Organic sessions" },
      { key: "users", label: "Active users" },
      { key: "keyEvents", label: "Key events" },
      { key: "engagement", label: "Engagement rate" },
    ],
  },
  // ── Keyword research ────────────────────────────────────────────────────
  keyword_table: {
    label: "Keyword table",
    hint: "Research results",
    group: "Keyword research and Google results",
    fill: "data",
    source: "keywords",
    settings: ["title", "limit", "appendix"],
  },
  seasonality: {
    label: "Seasonality",
    hint: "Monthly searches, bars",
    group: "Keyword research and Google results",
    fill: "data",
    source: "keywords",
    settings: ["title", "keyword"],
  },
  serp: {
    label: "Google results",
    hint: "Top 10 for one search, you highlighted",
    group: "Keyword research and Google results",
    fill: "data",
    source: "keywords",
    settings: ["title", "keyword"],
  },
  // ── Backlinks ───────────────────────────────────────────────────────────
  backlinks_kpis: {
    label: "KPI tiles",
    hint: "Then vs now",
    group: "Backlinks",
    fill: "data",
    source: "backlinks",
    settings: ["title", "tiles"],
    tiles: [
      { key: "backlinks", label: "Backlinks" },
      { key: "domains", label: "Linking sites" },
      { key: "rank", label: "Rank" },
      { key: "spam", label: "Spam score" },
    ],
  },
  backlinks_compare: {
    label: "You vs competitors",
    hint: "Comparison bars",
    group: "Backlinks",
    fill: "data",
    source: "backlinks",
    settings: ["title", "competitors"],
  },
  backlinks_domains: {
    label: "Linking sites",
    hint: "Table",
    group: "Backlinks",
    fill: "data",
    source: "backlinks",
    settings: ["title", "limit", "appendix"],
  },
  // ── Site audit ──────────────────────────────────────────────────────────
  audit_kpis: {
    label: "KPI tiles",
    hint: "Crawl overview",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title"],
  },
  audit_status: {
    label: "Pages by status",
    hint: "Stacked bar",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title"],
  },
  audit_issues: {
    label: "Fix these first",
    hint: "Issues table",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title", "limit", "appendix"],
  },
  audit_speed: {
    label: "Speed scores",
    hint: "Phone and computer",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title"],
  },
  audit_vitals: {
    label: "Page experience",
    hint: "Core Web Vitals",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title"],
  },
  audit_changes: {
    label: "Since the last audit",
    hint: "Then vs now",
    group: "Site audit and speed",
    fill: "data",
    source: "audit",
    settings: ["title"],
  },
  // ── Competitors ─────────────────────────────────────────────────────────
  competitors_table: {
    label: "Comparison table",
    hint: "You and each competitor",
    group: "Competitors and Domain overview",
    fill: "data",
    source: "competitors",
    settings: ["title"],
  },
  competitors_bars: {
    label: "Comparison bars",
    hint: "One metric across sites",
    group: "Competitors and Domain overview",
    fill: "data",
    source: "competitors",
    settings: ["title", "metric"],
  },
  competitors_positions: {
    label: "Keyword positions",
    hint: "Bands per site",
    group: "Competitors and Domain overview",
    fill: "data",
    source: "competitors",
    settings: ["title"],
  },
  // ── AI visibility ───────────────────────────────────────────────────────
  ai_kpis: {
    label: "KPI tiles",
    hint: "Then vs now",
    group: "AI visibility",
    fill: "data",
    source: "ai",
    settings: ["title"],
  },
  ai_matrix: {
    label: "Question by AI tool",
    hint: "Matrix",
    group: "AI visibility",
    fill: "data",
    source: "ai",
    settings: ["title", "limit"],
  },
  ai_share: {
    label: "Share of answers",
    hint: "You vs competitors",
    group: "AI visibility",
    fill: "data",
    source: "ai",
    settings: ["title", "limit"],
  },
  ai_sources: {
    label: "Sources AI cites",
    hint: "Table",
    group: "AI visibility",
    fill: "data",
    source: "ai",
    settings: ["title", "limit", "appendix"],
  },
  // ── Action Plan ─────────────────────────────────────────────────────────
  plan_progress: {
    label: "Progress",
    hint: "Steps done",
    group: "Action Plan",
    fill: "data",
    source: "plan",
  },
  plan_steps: {
    label: "Steps",
    hint: "Numbered, with done state",
    group: "Action Plan",
    fill: "data",
    source: "plan",
    settings: ["title", "limit"],
  },
  plan_standing: {
    label: "Starting point",
    hint: "Grid with status dots",
    group: "Action Plan",
    fill: "data",
    source: "plan",
    settings: ["title"],
  },
  // ── Tracked businesses ──────────────────────────────────────────────────
  business_card: {
    label: "Business card",
    hint: "One listing",
    group: "Tracked businesses",
    fill: "data",
    source: "local",
  },
  businesses_table: {
    label: "Businesses table",
    hint: "All tracked listings",
    group: "Tracked businesses",
    fill: "data",
    source: "local",
    settings: ["title"],
  },
  // ── More data ───────────────────────────────────────────────────────────
  reviews_summary: {
    label: "Review summary",
    hint: "Stars and replies",
    group: "More data",
    fill: "data",
    source: "reviews",
    settings: ["title"],
  },
  reviews_list: {
    label: "Review list",
    hint: "Newest first, with your reply",
    group: "More data",
    fill: "data",
    source: "reviews",
    settings: ["title", "limit"],
  },
  questions: {
    label: "Questions and answers",
    hint: "From your Google listing",
    group: "More data",
    fill: "data",
    source: "reviews",
    settings: ["title", "limit"],
  },
  business_updates: {
    label: "Business updates",
    hint: "Posts on your Google listing",
    group: "More data",
    fill: "data",
    source: "reviews",
    settings: ["title", "limit"],
  },
  index_status: {
    label: "Index status",
    hint: "Can Google show these pages?",
    group: "More data",
    fill: "data",
    source: "gsc",
    settings: ["title", "limit"],
  },
  ga4_setup: {
    label: "Setup checks",
    hint: "Google Analytics measurement health",
    group: "More data",
    fill: "data",
    source: "ga4",
    settings: ["title"],
  },
  ai_answer: {
    label: "AI answer",
    hint: "What the AI tool said",
    group: "More data",
    fill: "data",
    source: "ai",
    settings: ["title"],
  },
  sources_list: {
    label: "Sources list",
    hint: "Links behind a finding",
    group: "More data",
    fill: "data",
    source: "web",
    settings: ["title", "limit"],
  },
  activity_log: {
    label: "Activity log",
    hint: "What was done and when",
    group: "More data",
    fill: "data",
    source: "context",
    settings: ["title", "limit"],
  },
  prompt_table: {
    label: "Keyword table, prompt version",
    hint: "AI questions people ask",
    group: "More data",
    fill: "data",
    source: "ai",
    settings: ["title", "limit"],
  },
} as const satisfies Record<string, BlockDef>;

export type ReportBlockType = keyof typeof REPORT_BLOCKS;
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.keys returns string[]; these are the REPORT_BLOCKS keys
const REPORT_BLOCK_TYPES = Object.keys(REPORT_BLOCKS) as [
  ReportBlockType,
  ...ReportBlockType[],
];

/** Chart forms of the chart kit, and the data each can draw. */
export const CHART_FORMS = {
  line: "Line",
  columns: "Columns",
  bars: "Bars",
  stacked: "Stacked bar",
  share: "Share (donut)",
  sparkline: "Sparkline",
  heatmap: "Heatmap",
  distribution: "Distribution",
  before_after: "Before and after",
  movement: "Ranking movement",
  funnel: "Funnel",
} as const;
export type ChartForm = keyof typeof CHART_FORMS;

/** What a chart can show. Each names the forms it fits; the first is its default. */
export const CHART_METRICS = {
  rank_position: {
    label: "Average position, rank tracking",
    forms: ["line", "columns", "sparkline"],
  },
  rank_bands: {
    label: "Keywords by position band",
    forms: ["stacked", "bars", "share"],
  },
  rank_movement: {
    label: "Rank tracking movement",
    forms: ["movement", "before_after", "bars"],
  },
  gsc_clicks: {
    label: "Search Console clicks by day",
    forms: ["line", "columns", "sparkline"],
  },
  gsc_devices: {
    label: "Search Console clicks by device",
    forms: ["share", "bars", "stacked"],
  },
  ga4_channels: {
    label: "Sessions by channel",
    forms: ["stacked", "share", "bars"],
  },
  ga4_devices: {
    label: "Sessions by device",
    forms: ["share", "bars", "stacked"],
  },
  ga4_funnel: {
    label: "Sessions to key events",
    forms: ["funnel", "bars"],
  },
  backlinks_domains: {
    label: "Linking sites over time",
    forms: ["line", "columns", "before_after"],
  },
  backlinks_spam: {
    label: "Spam score of linking sites",
    forms: ["distribution", "bars"],
  },
  competitor_traffic: {
    label: "Google visits a month, you vs competitors",
    forms: ["bars", "columns"],
  },
  competitor_domains: {
    label: "Linking sites, you vs competitors",
    forms: ["bars", "columns"],
  },
  competitor_reviews: {
    label: "Google reviews, you vs competitors",
    forms: ["bars", "columns"],
  },
  audit_status: {
    label: "Audit pages by status",
    forms: ["stacked", "share", "bars"],
  },
  audit_severity: {
    label: "Audit issues by severity",
    forms: ["stacked", "bars", "share"],
  },
  audit_scores: {
    label: "Speed scores, then vs now",
    forms: ["before_after", "bars"],
  },
  speed_distribution: {
    label: "Speed score per page",
    forms: ["distribution", "bars"],
  },
  keyword_difficulty: {
    label: "Keyword difficulty",
    forms: ["distribution", "bars"],
  },
  keyword_intent: {
    label: "Keyword intent",
    forms: ["share", "bars", "stacked"],
  },
  seasonality: {
    label: "Monthly searches for a keyword",
    forms: ["columns", "line"],
  },
  local_movement: {
    label: "Google Maps average rank, then vs now",
    forms: ["movement", "before_after", "bars"],
  },
  ai_mentions: {
    label: "AI answers naming you over time",
    forms: ["line", "columns", "sparkline"],
  },
  ai_matrix: {
    label: "AI mentions by question and tool",
    forms: ["heatmap"],
  },
  review_stars: {
    label: "Google review stars",
    forms: ["distribution", "bars"],
  },
} as const satisfies Record<string, { label: string; forms: ChartForm[] }>;
export type ChartMetric = keyof typeof CHART_METRICS;

export const RUN_CHOICES = {
  latest: "Latest check",
  this_month: "Latest check this month",
} as const;
export const COMPARE_CHOICES = {
  previous: "The check before",
  month_start: "The first check this month",
  year_ago: "Same month last year",
  none: "Nothing",
} as const;
export const DEVICE_CHOICES = {
  mobile: "Phone",
  desktop: "Computer",
  both: "Both, side by side",
} as const;

const shortText = z.string().trim().max(2_000);

export const reportBlockOptionsSchema = z
  .object({
    run: z.enum(["latest", "this_month"]).optional(),
    compare: z.enum(["previous", "month_start", "year_ago", "none"]).optional(),
    device: z.enum(["mobile", "desktop", "both"]).optional(),
    tiles: z.array(z.string().max(40)).max(8).optional(),
    competitors: z.boolean().optional(),
    limit: z.number().int().min(1).max(500).optional(),
    keyword: z.string().trim().max(200).optional(),
    appendix: z.boolean().optional(),
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.keys returns string[]; these are the CHART_FORMS keys
    chart: z.enum(Object.keys(CHART_FORMS) as [ChartForm]).optional(),
    metric: z.string().max(60).optional(),
    columns: z.enum(["2", "2:1", "1:2", "3"]).optional(),
    size: z.enum(["s", "m", "l"]).optional(),
    weight: z.enum(["thin", "section"]).optional(),
    style: z.enum(["bullets", "numbers"]).optional(),
    source: z.string().max(40).optional(),
  })
  .strict();
export type ReportBlockOptions = z.infer<typeof reportBlockOptionsSchema>;

export type ReportBlock = {
  id: string;
  type: ReportBlockType;
  title?: string;
  subtitle?: string;
  /** Typed words: Notes, Note, Paragraph, Cover label, Sign-off. */
  text?: string;
  /** Typed list items. */
  items?: string[];
  /** Glossary terms. */
  terms?: { term: string; definition: string }[];
  /** What SAM should say, for blocks SAM writes. */
  prompt?: string;
  author?: string;
  name?: string;
  options?: ReportBlockOptions;
  /** Columns and Grid: the blocks inside. */
  children?: ReportBlock[];
};

const reportBlockSchema: z.ZodType<ReportBlock> = z.lazy(() =>
  z
    .object({
      id: z
        .string()
        .trim()
        .min(1)
        .max(40)
        .regex(/^[A-Za-z0-9_-]+$/, "Block ids use letters, digits, _ and -."),
      type: z.enum(REPORT_BLOCK_TYPES),
      title: z.string().trim().max(200).optional(),
      subtitle: z.string().trim().max(300).optional(),
      text: shortText.optional(),
      items: z.array(z.string().trim().max(400)).max(20).optional(),
      terms: z
        .array(
          z.object({
            term: z.string().trim().min(1).max(80),
            definition: z.string().trim().min(1).max(400),
          }),
        )
        .max(30)
        .optional(),
      prompt: z.string().trim().max(1_000).optional(),
      author: z.string().trim().max(120).optional(),
      name: z.string().trim().max(120).optional(),
      options: reportBlockOptionsSchema.optional(),
      children: z.array(reportBlockSchema).max(6).optional(),
    })
    .strict(),
);

const REPORT_TEMPLATE_MAX_BLOCKS = 40;

export const reportBlockListSchema = z
  .array(reportBlockSchema)
  .min(1, "A template needs at least one block.")
  .max(REPORT_TEMPLATE_MAX_BLOCKS)
  .superRefine((blocks, ctx) => {
    const seen = new Set<string>();
    const walk = (list: ReportBlock[]) => {
      for (const block of list) {
        if (seen.has(block.id)) {
          ctx.addIssue({
            code: "custom",
            message: `Block id "${block.id}" is used twice. Each block needs its own id.`,
          });
        }
        seen.add(block.id);
        if (block.children) walk(block.children);
      }
    };
    walk(blocks);
  });

/** Words SAM wrote for one block, passed when a report is made. */
export const reportBlockTextSchema = z
  .object({
    blockId: z.string().min(1).max(40),
    text: z.string().trim().max(1_500).optional(),
    items: z.array(z.string().trim().min(1).max(400)).max(10).optional(),
    recommendations: z
      .array(
        z.object({
          priority: z.enum(["fix", "next", "later"]),
          title: z.string().trim().min(1).max(160),
          why: z.string().trim().min(1).max(400),
          who: z.string().trim().max(80).optional(),
        }),
      )
      .max(6)
      .optional(),
  })
  .strict();
export type ReportBlockText = z.infer<typeof reportBlockTextSchema>;

/** A short, unique block id. */
export function newBlockId(taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let n = used.size + 1; ; n += 1) {
    const id = `b${n}`;
    if (!used.has(id)) return id;
  }
}

/**
 * The starter "Monthly ranking report": the two-page example on the Reports
 * canvas. Every project can add it from the Report templates page.
 */
export const MONTHLY_RANKING_TEMPLATE = {
  name: "Monthly ranking report",
  description:
    "Each month after the rank check: what moved on Google, where you stand, and what to do next.",
  blocks: [
    {
      id: "summary",
      type: "summary",
      prompt:
        "Three sentences for the owner: how many keywords moved up, the biggest jump, and where the most searched keyword stands.",
    },
    {
      id: "tiles",
      type: "rank_kpis",
      options: {
        run: "latest",
        compare: "previous",
        device: "mobile",
        tiles: ["page1", "top3", "average", "up"],
      },
    },
    {
      id: "bands",
      type: "rank_bands",
      title: "Keywords by position",
      options: { compare: "previous", device: "mobile" },
    },
    {
      id: "moves",
      type: "chart",
      title: "Biggest moves",
      subtitle: "Top 3 up, top 2 down",
      options: { chart: "movement", metric: "rank_movement", device: "mobile" },
    },
    { id: "break", type: "page_break" },
    {
      id: "keywords",
      type: "rank_table",
      title: "All keywords",
      subtitle: "Most searched first",
      options: { compare: "previous", device: "mobile" },
    },
    {
      id: "trend",
      type: "rank_trend",
      title: "Average position, last 6 months",
      subtitle: "Lower is better · monthly checks",
      options: { device: "mobile", limit: 6 },
    },
    { id: "break2", type: "page_break" },
    {
      id: "next",
      type: "recommendations",
      title: "Next month",
      subtitle: "From your action plan and this month's numbers",
      prompt:
        "Three next steps for the coming month, most important first, each tied to a keyword or page in this report.",
      options: { limit: 3 },
    },
    {
      id: "nextcheck",
      type: "note",
      title: "Note",
      prompt:
        "One sentence: when the next rank check runs and what it will show, e.g. 'The next rank check is on the 1st; this report updates the same day.'",
    },
    {
      id: "words",
      type: "glossary",
      title: "Words in this report",
      terms: [
        {
          term: "Position",
          definition:
            "Where your site shows in Google's results for a keyword. 1 is the top; 1 to 10 is page 1.",
        },
        {
          term: "Searches/mo",
          definition:
            "About how many times a month people search for the keyword on Google.",
        },
      ],
    },
    { id: "methods", type: "methods" },
    {
      id: "signoff",
      type: "sign_off",
      text: "Questions about this report? Reply to this email or call us.",
    },
  ] satisfies ReportBlock[],
};
