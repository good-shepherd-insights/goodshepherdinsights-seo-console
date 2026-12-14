import { sortBy } from "remeda";
import { day, fullDay } from "@/server/features/reports/blocks/format";
import { plain, readPlan } from "@/server/features/reports/blocks/sources/plan";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * The More data sheet. Reviews, questions and business updates are fetched
 * live by the Google Maps tools and not kept, so their blocks stay out of a
 * report until those tools save what they fetch. The activity log is the
 * Action Plan's done marks; a sources list is the links typed in the block.
 */

const NOT_KEPT =
  "Waypoint doesn't keep Google reviews, questions or updates yet, so this block stays out of the report.";

export async function notKept(): Promise<Resolved> {
  return empty(NOT_KEPT);
}

export async function activityLog(
  block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const read = await readPlan(ctx);
  if (!read || read.done.size === 0)
    return empty(
      "Mark Action Plan steps done and they show here with the date.",
    );
  const steps = new Map(read.plan.steps.map((step) => [step.key, step.title]));
  const rows = sortBy(
    [...read.done.entries()].flatMap(([key, at]) => {
      const title = steps.get(key);
      return title && at ? [{ title: plain(title), at }] : [];
    }),
    [(row) => row.at, "desc"],
  ).slice(0, block.options?.limit ?? 10);
  if (rows.length === 0)
    return empty(
      "Mark Action Plan steps done and they show here with the date.",
    );
  return {
    state: "ready",
    date: rows[0]?.at,
    title: "What was done",
    caption: "Newest first",
    facts: rows.map((row) => `Done on ${fullDay(row.at)}: ${row.title}.`),
    method: { label: "Activity", detail: "Action Plan steps marked done" },
    body: (
      <ul className="lst2">
        {rows.map((row) => (
          <li key={`${row.title}${row.at}`}>
            {row.title}
            <span>{day(row.at)}</span>
          </li>
        ))}
      </ul>
    ),
  };
}

export async function sourcesList(block: ReportBlock): Promise<Resolved> {
  const items = (block.items ?? []).map((item) => item.trim()).filter(Boolean);
  if (items.length === 0) return empty("Type the links, one per line.");
  return {
    state: "ready",
    bare: !block.title,
    body: (
      <ul className="lst2">
        {items.slice(0, block.options?.limit ?? 20).map((item) => (
          <li key={item}>
            {item}
            <span />
          </li>
        ))}
      </ul>
    ),
  };
}
