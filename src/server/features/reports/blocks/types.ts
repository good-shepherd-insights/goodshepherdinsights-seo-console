import type { ReactNode } from "react";
import type { ReportBlock, ReportBlockText } from "@/shared/report-blocks";

/*
 * What every block becomes when a report is made. The state rules on the
 * Report blocks States sheet live here once, so no block needs its own:
 * empty and not-connected blocks are left out of the report, old data is
 * dated in the block header, a failed run falls back to the one before with
 * a sentence saying so, and a cut table says how many rows are shown.
 */

export type BlockState =
  | "ready"
  | "stale"
  | "failed"
  | "partial"
  | "empty"
  | "not_connected";

export type MethodLine = { label: string; detail: string };

export type Resolved = {
  state: BlockState;
  /** The run the block shows, for its header date and the old-data rule. */
  date?: string | null;
  title?: string;
  caption?: string;
  /** "The Dec 10 run failed. Showing Nov 10." */
  note?: string;
  /** "Showing 25 of 48, sorted by searches." */
  partial?: string;
  body?: ReactNode;
  /** The whole list, printed in the appendix when a table is cut. */
  appendix?: { title: string; caption: string; body: ReactNode };
  /** Numbers SAM may use, one line each, in plain words. */
  facts?: string[];
  /** Two to four key numbers the Executive summary can show. */
  headline?: { value: string; label: string }[];
  /** Its line in Methods and sources, and the tool named in the footer. */
  method?: MethodLine;
  /** Why an empty block is empty, for the editor preview and SAM. */
  missing?: string;
  /** Layout blocks drawn without a block header. */
  bare?: boolean;
  /** Tables and lists may split across pages. */
  splits?: boolean;
};

export type ReportProject = {
  id: string;
  name: string;
  domain: string | null;
  locationCode: number | null;
};

/** One report being made: the project, and each source read once. */
export type ReportContext = {
  project: ReportProject;
  organizationId: string;
  brandName: string;
  competitors: { domain: string; name: string }[];
  now: string;
  /** Reads a source once per report, whatever number of blocks use it. */
  once: <T>(key: string, read: () => Promise<T>) => Promise<T>;
  /** SAM's words for the blocks it writes, by block id. */
  texts: Map<string, ReportBlockText>;
  /** True in the editor preview: SAM's slots show what SAM will write. */
  preview: boolean;
};

export type BlockLoader = (
  block: ReportBlock,
  ctx: ReportContext,
) => Promise<Resolved>;

export const empty = (missing: string): Resolved => ({
  state: "empty",
  missing,
});
export const notConnected = (missing: string): Resolved => ({
  state: "not_connected",
  missing,
});
