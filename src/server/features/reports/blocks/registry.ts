import { chart } from "@/server/features/reports/blocks/chart";
import { analysisBlock } from "@/server/features/reports/blocks/sources/analyses";
import {
  aiAnswer,
  aiKpis,
  aiMatrix,
  aiShare,
  aiSources,
  promptTable,
} from "@/server/features/reports/blocks/sources/ai";
import {
  auditChanges,
  auditIssues,
  auditKpis,
  auditSpeed,
  auditStatus,
  auditVitals,
} from "@/server/features/reports/blocks/sources/audit";
import {
  backlinksCompare,
  backlinksDomains,
  backlinksKpis,
} from "@/server/features/reports/blocks/sources/backlinks";
import {
  competitorsBars,
  competitorsPositions,
  competitorsTable,
} from "@/server/features/reports/blocks/sources/competitors";
import {
  ga4Kpis,
  ga4Setup,
} from "@/server/features/reports/blocks/sources/ga4";
import {
  gscKpis,
  gscQueries,
  gscStriking,
  gscTrend,
  indexStatus,
} from "@/server/features/reports/blocks/sources/gsc";
import {
  keywordTable,
  seasonality,
  serp,
} from "@/server/features/reports/blocks/sources/keywords";
import {
  businessCard,
  businessesTable,
  localCompetitors,
  localGrid,
  localKpis,
  localTable,
} from "@/server/features/reports/blocks/sources/local";
import {
  activityLog,
  notKept,
  sourcesList,
} from "@/server/features/reports/blocks/sources/more";
import {
  planProgress,
  planStanding,
  planSteps,
  recommendations,
} from "@/server/features/reports/blocks/sources/plan";
import {
  rankBands,
  rankKpis,
  rankMovers,
  rankTable,
  rankTrend,
} from "@/server/features/reports/blocks/sources/rank";
import {
  glossary,
  heading,
  layout,
  list,
  note,
  notes,
  quote,
  samText,
  signOff,
} from "@/server/features/reports/blocks/textBlocks";
import type { BlockLoader } from "@/server/features/reports/blocks/types";
import type { ReportBlockType } from "@/shared/report-blocks";

/**
 * The loader of every block type. Summary, methods, contents, cover,
 * branding, KPI, columns and grid are built in render.tsx from the others.
 */
export const LOADERS: Partial<Record<ReportBlockType, BlockLoader>> = {
  heading,
  subheading: heading,
  sam_text: samText,
  paragraph: samText,
  takeaway: samText,
  figure_text: samText,
  notes,
  list,
  quote,
  recommendations,
  note,
  glossary,
  page_break: layout,
  spacer: layout,
  divider: layout,
  legend: layout,
  appendix: layout,
  image: layout,
  sign_off: signOff,
  chart,

  rank_kpis: rankKpis,
  rank_bands: rankBands,
  rank_trend: rankTrend,
  rank_table: rankTable,
  rank_movers: rankMovers,

  local_grid: localGrid,
  local_kpis: localKpis,
  local_table: localTable,
  local_competitors: localCompetitors,
  business_card: businessCard,
  businesses_table: businessesTable,

  gsc_kpis: gscKpis,
  gsc_trend: gscTrend,
  gsc_queries: gscQueries,
  gsc_striking: gscStriking,
  index_status: indexStatus,
  analysis_traffic_drop: analysisBlock,
  analysis_weekly: analysisBlock,
  analysis_losing_pages: analysisBlock,
  analysis_competing_pages: analysisBlock,
  analysis_sudden_changes: analysisBlock,
  analysis_lost_searches: analysisBlock,
  analysis_clicks_vs_visits: analysisBlock,
  ga4_kpis: ga4Kpis,
  ga4_setup: ga4Setup,

  keyword_table: keywordTable,
  seasonality,
  serp,

  backlinks_kpis: backlinksKpis,
  backlinks_compare: backlinksCompare,
  backlinks_domains: backlinksDomains,

  audit_kpis: auditKpis,
  audit_status: auditStatus,
  audit_issues: auditIssues,
  audit_speed: auditSpeed,
  audit_vitals: auditVitals,
  audit_changes: auditChanges,

  competitors_table: competitorsTable,
  competitors_bars: competitorsBars,
  competitors_positions: competitorsPositions,

  ai_kpis: aiKpis,
  ai_matrix: aiMatrix,
  ai_share: aiShare,
  ai_sources: aiSources,
  ai_answer: aiAnswer,
  prompt_table: promptTable,

  plan_progress: planProgress,
  plan_steps: planSteps,
  plan_standing: planStanding,

  reviews_summary: notKept,
  reviews_list: notKept,
  questions: notKept,
  business_updates: notKept,
  sources_list: sourcesList,
  activity_log: activityLog,
};
