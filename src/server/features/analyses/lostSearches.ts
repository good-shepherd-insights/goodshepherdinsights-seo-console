import {
  against,
  gscBy,
  LOST_MIN_CLICKS,
  NO_SC,
  periods,
  SC,
  SC_LIMIT,
  source,
} from "@/server/features/analyses/analysisData";
import { num } from "@/server/features/reports/blocks/format";
import type { AnalysisResult } from "@/shared/analyses";

// Searches you stopped getting clicks from: searches with clicks in the 28
// days before and none now, from the saved history.

export async function lostSearches(
  projectId: string,
  saved: { gsc: string | null },
): Promise<AnalysisResult> {
  if (!saved.gsc) return { status: "no_history", message: NO_SC };
  const { current, previous } = periods(saved.gsc, 28);
  const [now, before] = await Promise.all([
    gscBy(projectId, "query", current),
    gscBy(projectId, "query", previous),
  ]);
  if (before.length === 0)
    return {
      status: "no_history",
      message:
        "The 28 days before the last saved month aren't saved yet, so there is nothing to compare with.",
    };
  const nowByKey = new Map(now.map((row) => [row.key, row]));
  // `before` comes most clicks first, so `lost` does too.
  const lost = before
    .filter((row) => row.clicks >= LOST_MIN_CLICKS)
    .flatMap((row) => {
      const after = nowByKey.get(row.key);
      return !after || after.clicks === 0
        ? [{ row, after: after ?? null }]
        : [];
    });
  const shown = lost.filter((entry) => entry.after);
  const bySearch = source(`${SC}, by search`, current, previous);
  return {
    status: "ready",
    period: against(current, previous),
    tiles: [
      {
        label: "Still shown, no clicks",
        value: num(shown.length),
        detail: "searches",
      },
      {
        label: "No longer seen",
        value: num(lost.length - shown.length),
        detail: "searches",
      },
    ],
    findings: lost.length
      ? [
          {
            source: bySearch,
            text: `Searches that still show your site but send no clicks now: ${num(shown.length)} (${num(shown.reduce((s, e) => s + e.row.clicks, 0))} clicks before).`,
          },
          {
            source: bySearch,
            text: `Searches with clicks before and no saved rows now (lost, or too rare for Google to report): ${num(lost.length - shown.length)}.`,
          },
        ]
      : [
          {
            source: bySearch,
            text: `No search with at least ${LOST_MIN_CLICKS} clicks before went to zero.`,
          },
        ],
    tables: [
      {
        title: "Searches that stopped sending clicks",
        columns: [
          { header: "Search" },
          { header: "Clicks before", right: true },
          { header: "Now" },
        ],
        rows: lost
          .slice(0, 25)
          .map(({ row, after }) => [
            row.key,
            num(row.clicks),
            after
              ? `Shown ${num(after.impressions)} times, no clicks`
              : "No saved rows",
          ]),
        empty: "None.",
      },
    ],
    limits: [
      SC_LIMIT,
      `Searches with fewer than ${LOST_MIN_CLICKS} clicks before are left out.`,
    ],
  };
}
