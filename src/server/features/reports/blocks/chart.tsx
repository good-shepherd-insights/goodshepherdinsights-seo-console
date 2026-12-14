import type { ReactNode } from "react";
import {
  isChart,
  type ChartData,
  type ChartResult,
} from "@/server/features/reports/blocks/chartData";
import { num } from "@/server/features/reports/blocks/format";
import {
  BeforeAfter,
  Bars,
  Columns,
  Distribution,
  Donut,
  Funnel,
  Heatmap,
  LineChart,
  Movement,
  SERIES_COLORS,
  STATUS_COLORS,
  Sparkline,
  Stacked,
} from "@/server/features/reports/blocks/kit";
import { aiChart } from "@/server/features/reports/blocks/sources/ai";
import { auditChart } from "@/server/features/reports/blocks/sources/audit";
import { backlinksChart } from "@/server/features/reports/blocks/sources/backlinks";
import { competitorsChart } from "@/server/features/reports/blocks/sources/competitors";
import {
  ga4Funnel,
  ga4Parts,
} from "@/server/features/reports/blocks/sources/ga4";
import { gscChart } from "@/server/features/reports/blocks/sources/gsc";
import { keywordsChart } from "@/server/features/reports/blocks/sources/keywords";
import {
  localMovementChart,
  localReviewsChart,
} from "@/server/features/reports/blocks/sources/local";
import { rankChart } from "@/server/features/reports/blocks/sources/rank";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import {
  CHART_METRICS,
  type ChartForm,
  type ChartMetric,
  type ReportBlock,
} from "@/shared/report-blocks";

/*
 * The Chart block: a metric (what it shows) read from its source, drawn in
 * the form the template picked. A form that doesn't fit the metric's data
 * falls back to the metric's first form.
 */

type Read = (
  block: ReportBlock,
  ctx: ReportContext,
) => Promise<ChartResult | { resolved: Resolved; body: ReactNode } | null>;

const READS: Record<ChartMetric, Read> = {
  rank_position: (b, c) => rankChart(b, c, "position"),
  rank_bands: (b, c) => rankChart(b, c, "bands"),
  rank_movement: (b, c) => rankChart(b, c, "movement"),
  gsc_clicks: (_b, c) => gscChart(c, "clicks"),
  gsc_devices: (_b, c) => gscChart(c, "devices"),
  ga4_channels: (_b, c) => ga4Parts(c, "channel"),
  ga4_devices: (_b, c) => ga4Parts(c, "device"),
  ga4_funnel: (_b, c) => ga4Funnel(c),
  backlinks_domains: (_b, c) => backlinksChart(c, "domains"),
  backlinks_spam: async () =>
    empty("Waypoint doesn't keep spam scores per linking site yet."),
  competitor_traffic: (_b, c) => competitorsChart(c, "competitor_traffic"),
  competitor_domains: (_b, c) => competitorsChart(c, "competitor_domains"),
  competitor_reviews: (_b, c) => localReviewsChart(c),
  audit_status: (_b, c) => auditChart(c, "status"),
  audit_severity: (_b, c) => auditChart(c, "severity"),
  audit_scores: (_b, c) => auditChart(c, "speed"),
  speed_distribution: (_b, c) => auditChart(c, "speed"),
  keyword_difficulty: (b, c) => keywordsChart(b, c, "difficulty"),
  keyword_intent: (b, c) => keywordsChart(b, c, "intent"),
  seasonality: (b, c) => keywordsChart(b, c, "seasonality"),
  local_movement: (_b, c) => localMovementChart(c),
  ai_mentions: async () =>
    empty("AI mentions over time need more than one AI visibility check."),
  ai_matrix: (_b, c) => aiChart(c, "matrix"),
  review_stars: async () => empty("Waypoint doesn't keep Google reviews yet."),
};

function draw(form: ChartForm, data: ChartData): ReactNode | null {
  switch (data.shape) {
    case "time": {
      const format = (v: number) => num(v, data.digits ?? 0);
      const first = data.series[0];
      if (form === "columns" && first)
        return (
          <Columns
            label={data.label}
            values={first.points.map((p) => ({
              label: p.label,
              value: p.value ?? 0,
            }))}
            colors={[first.color]}
            format={format}
          />
        );
      if (form === "sparkline" && first)
        return (
          <Sparkline
            values={first.points.flatMap((p) =>
              p.value === null ? [] : [p.value],
            )}
            color={first.color}
            lowerIsBetter={data.lowerIsBetter}
          />
        );
      if (form === "line")
        return (
          <LineChart
            label={data.label}
            series={data.series}
            lowerIsBetter={data.lowerIsBetter}
            format={format}
          />
        );
      return null;
    }
    case "parts": {
      const last = data.rows.at(-1);
      if (form === "stacked") return <Stacked rows={data.rows} />;
      if (form === "share" && last)
        return <Donut label={last.label} parts={last.parts} />;
      if (form === "bars" && last)
        return (
          <Bars
            rows={last.parts.map((p) => ({
              label: p.label,
              value: p.value,
              color: p.color,
            }))}
          />
        );
      return null;
    }
    case "pairs": {
      if (form === "movement")
        return (
          <Movement
            label={data.label}
            rows={data.rows}
            thenLabel={data.thenLabel}
            nowLabel={data.nowLabel}
            lowerIsBetter={data.lowerIsBetter}
            line={data.line}
          />
        );
      if (form === "before_after")
        return (
          <BeforeAfter
            label={data.label}
            rows={data.rows.map((r) => ({
              label: r.label,
              before: r.from,
              after: r.to,
            }))}
            max={Math.max(...data.rows.flatMap((r) => [r.from, r.to]))}
            thenLabel={data.thenLabel}
            nowLabel={data.nowLabel}
          />
        );
      if (form === "bars") {
        const better = (r: { from: number; to: number }) =>
          data.lowerIsBetter ? r.from - r.to : r.to - r.from;
        return (
          <Bars
            rows={data.rows.map((r) => ({
              label: r.label,
              value: better(r),
              color: better(r) >= 0 ? STATUS_COLORS.good : STATUS_COLORS.fix,
            }))}
            format={(v) => (v > 0 ? `↑${v}` : v < 0 ? `↓${-v}` : "0")}
          />
        );
      }
      return null;
    }
    case "values": {
      const format = (v: number) => num(v, data.digits ?? 0);
      if (form === "bars") return <Bars rows={data.rows} format={format} />;
      if (form === "columns")
        return (
          <Columns
            label="Comparison"
            values={data.rows.map((r) => ({ label: r.label, value: r.value }))}
            colors={data.rows.map(
              (r, i) => r.color ?? SERIES_COLORS[i] ?? "#9a9a9a",
            )}
            format={format}
          />
        );
      return null;
    }
    case "buckets":
      if (form === "distribution")
        return <Distribution label={data.label} buckets={data.buckets} />;
      if (form === "bars")
        return (
          <Bars
            rows={data.buckets.map((b) => ({
              label: b.label,
              value: b.count,
              color: b.color,
            }))}
          />
        );
      return null;
    case "funnel":
      if (form === "funnel") return <Funnel steps={data.steps} />;
      if (form === "bars")
        return (
          <Bars
            rows={data.steps.map((s, i) => ({
              label: s.label,
              value: s.value,
              color: SERIES_COLORS[i],
            }))}
          />
        );
      return null;
    case "matrix":
      if (form === "heatmap")
        return (
          <Heatmap
            label={data.label}
            rows={data.rows}
            columns={data.columns}
            cells={data.cells}
            max={data.max}
          />
        );
      return null;
  }
}

export async function chart(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an unknown key finds no def and returns below
  const metric = block.options?.metric as ChartMetric | undefined;
  const def = metric ? CHART_METRICS[metric] : undefined;
  if (!metric || !def) return empty("Pick what the chart shows.");
  const result = await READS[metric](block, ctx);
  if (!result) return empty(`No data for ${def.label.toLowerCase()} yet.`);
  if (!("resolved" in result)) return result;
  if ("body" in result)
    return { ...result.resolved, title: def.label, body: result.body };
  if (!isChart(result)) return result;
  const picked = block.options?.chart ?? def.forms[0];
  const forms: readonly ChartForm[] = def.forms;
  const body =
    (forms.includes(picked) ? draw(picked, result.data) : null) ??
    forms.map((form) => draw(form, result.data)).find(Boolean) ??
    null;
  if (!body) return empty(`No data for ${def.label.toLowerCase()} yet.`);
  return { ...result.resolved, title: def.label, body };
}
