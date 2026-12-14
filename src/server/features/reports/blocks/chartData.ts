import type { Part, Series } from "@/server/features/reports/blocks/kit";
import type { Resolved } from "@/server/features/reports/blocks/types";

/*
 * What a chart metric reads, before a form draws it. Each metric returns one
 * of these shapes; the Chart block draws it in the form the template picked,
 * or in the metric's first form when the picked one doesn't fit the shape.
 */
export type ChartData =
  | {
      shape: "time";
      label: string;
      series: Series[];
      lowerIsBetter?: boolean;
      digits?: number;
    }
  | { shape: "parts"; rows: { label: string; parts: Part[] }[] }
  | {
      shape: "pairs";
      label: string;
      rows: { label: string; from: number; to: number }[];
      thenLabel: string;
      nowLabel: string;
      lowerIsBetter?: boolean;
      line?: { value: number; label: string };
    }
  | {
      shape: "values";
      rows: { label: string; value: number; color?: string; me?: boolean }[];
      digits?: number;
    }
  | {
      shape: "buckets";
      label: string;
      buckets: { label: string; count: number; color: string }[];
    }
  | { shape: "funnel"; steps: { label: string; value: number }[] }
  | {
      shape: "matrix";
      label: string;
      rows: string[];
      columns: string[];
      cells: (number | null)[][];
      max: number;
    };

export type ChartRead = { resolved: Resolved; data: ChartData };

/** A metric's answer: its chart, or why the block is empty. */
export type ChartResult = ChartRead | Resolved;

export const isChart = (result: ChartResult): result is ChartRead =>
  "data" in result && "resolved" in result;
