import { sort } from "remeda";
/*
 * The math of the ready-made analyses, ported from burns-gsc's analysis.mjs
 * (MIT). Pure: every input is rows or a daily series already read from the
 * saved history.
 */

/** Totals of one page, search, or search and page, over one period. */
export type KeyRow = {
  key: string;
  clicks: number;
  impressions: number;
  /** Impression-weighted average position; null with no impressions. */
  position: number | null;
};

const round = (value: number, digits = 1) =>
  Math.round(value * 10 ** digits) / 10 ** digits;
const pctChange = (now: number, before: number) =>
  before > 0 ? (100 * (now - before)) / before : null;

/**
 * Keys that lost clicks against the comparison period, most lost first. A
 * key missing from the current rows counts as 0 clicks now (`seenNow` false).
 */
export function clickLosses(current: KeyRow[], previous: KeyRow[]) {
  const now = new Map(current.map((row) => [row.key, row]));
  const losses = previous
    .map((before) => {
      const after = now.get(before.key);
      return {
        key: before.key,
        before,
        after: after ?? null,
        lost: before.clicks - (after?.clicks ?? 0),
      };
    })
    .filter((row) => row.lost > 0);
  return sort(losses, (a, b) => b.lost - a.lost);
}

export type DecayPattern =
  | "demand_drop"
  | "ranking_loss"
  | "ctr_loss"
  | "mixed";

/**
 * Decay: keys losing clicks against a baseline, per day when the periods
 * differ in length. Severity: severe is over 50% lost and at least 5 clicks,
 * moderate over 25%, mild over 10%. Keys with no current row are listed as
 * unobserved, not as a 100% loss.
 */
export function decay(
  current: KeyRow[],
  previous: KeyRow[],
  {
    curDays,
    prevDays,
    minBaselineClicks = 5,
    minImpressions = 100,
  }: {
    curDays: number;
    prevDays: number;
    minBaselineClicks?: number;
    minImpressions?: number;
  },
) {
  const now = new Map(current.map((row) => [row.key, row]));
  const scale = curDays / prevDays;
  const rows = [];
  const unobserved: KeyRow[] = [];
  for (const before of previous) {
    if (before.clicks < minBaselineClicks) continue;
    if (before.impressions < minImpressions) continue;
    const after = now.get(before.key);
    if (!after) {
      unobserved.push(before);
      continue;
    }
    const expected = before.clicks * scale;
    const lost = expected - after.clicks;
    const lossPct = expected > 0 ? (100 * lost) / expected : 0;
    if (!(lossPct > 10)) continue;
    const severity: "severe" | "moderate" | "mild" =
      lossPct > 50 && lost >= 5 ? "severe" : lossPct > 25 ? "moderate" : "mild";
    const positionDelta =
      after.position !== null && before.position !== null
        ? after.position - before.position
        : null;
    const impressionsPct = pctChange(
      after.impressions / curDays,
      before.impressions / prevDays,
    );
    const ctrPct = pctChange(
      after.impressions ? after.clicks / after.impressions : 0,
      before.impressions ? before.clicks / before.impressions : 0,
    );
    let pattern: DecayPattern = "mixed";
    // A large impressions drop wins: when demand collapses, the remaining
    // impressions come from other searches, which moves the average position
    // without a ranking loss.
    if (impressionsPct !== null && impressionsPct <= -50)
      pattern = "demand_drop";
    else if (positionDelta !== null && positionDelta >= 1)
      pattern = "ranking_loss";
    else if (impressionsPct !== null && impressionsPct <= -25)
      pattern = "demand_drop";
    else if (ctrPct !== null && ctrPct <= -20) pattern = "ctr_loss";
    // Two-period Poisson check: Var(cur - scale*prev) = cur + scale^2 * prev.
    const lowConfidence =
      lost < 2 * Math.sqrt(after.clicks + scale * scale * before.clicks);
    rows.push({
      key: before.key,
      severity,
      pattern,
      lowConfidence,
      clicksLost: round(lost),
      lossPct: round(lossPct),
      before,
      after,
    });
  }
  rows.sort((a, b) => b.clicksLost - a.clicksLost);
  unobserved.sort((a, b) => b.clicks - a.clicks);
  return { rows, unobserved };
}

/**
 * Cannibalization leads from search-by-page rows: searches where at least
 * two pages each get `minShare` of the times shown, with the normalized
 * entropy of that split (0 is one page, 1 an even split). Several pages near
 * position 1 is the sitelinks pattern, flagged and sorted last.
 */
export function cannibalization(
  rows: {
    query: string;
    page: string;
    clicks: number;
    impressions: number;
    position: number | null;
  }[],
  { minImpressions = 10, minShare = 0.1 } = {},
) {
  const byQuery = new Map<string, typeof rows>();
  for (const row of rows)
    byQuery.set(row.query, [...(byQuery.get(row.query) ?? []), row]);
  const out = [];
  for (const [query, pages] of byQuery) {
    const impressions = pages.reduce((sum, row) => sum + row.impressions, 0);
    if (impressions < minImpressions) continue;
    const significant = pages.filter(
      (row) => row.impressions / impressions >= minShare,
    );
    if (significant.length < 2) continue;
    const shown = significant.reduce((sum, row) => sum + row.impressions, 0);
    const entropy =
      -significant.reduce((sum, row) => {
        const q = row.impressions / shown;
        return sum + q * Math.log(q);
      }, 0) / Math.log(significant.length);
    const likelySitelinks =
      significant.filter((row) => row.position !== null && row.position <= 1.5)
        .length >= 2;
    out.push({
      query,
      impressions,
      clicks: pages.reduce((sum, row) => sum + row.clicks, 0),
      entropy: round(entropy, 3),
      likelySitelinks,
      pages: sort(significant, (a, b) => b.impressions - a.impressions).map(
        (row) => ({ ...row, share: row.impressions / impressions }),
      ),
    });
  }
  out.sort(
    (a, b) =>
      Number(a.likelySitelinks) - Number(b.likelySitelinks) ||
      b.impressions * b.entropy - a.impressions * a.entropy,
  );
  return out;
}

const mean = (a: number[], i: number, j: number) => {
  let sum = 0;
  for (let k = i; k < j; k++) sum += a[k];
  return sum / (j - i);
};
const median = (a: number[]) => {
  const s = sort(a, (x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
function fitLine(a: number[], i: number, j: number) {
  const n = j - i;
  const xm = (n - 1) / 2;
  const ym = mean(a, i, j);
  let sxy = 0;
  let sxx = 0;
  for (let k = 0; k < n; k++) {
    sxy += (k - xm) * (a[i + k] - ym);
    sxx += (k - xm) ** 2;
  }
  const slope = sxx ? sxy / sxx : 0;
  return (x: number) => ym + slope * (x - i - xm);
}

type ChangePoint = {
  index: number;
  beforeMean: number;
  afterMean: number;
  relChangePct: number | null;
  /** Two opposite breaks within 21 days that end within 20% of the start. */
  shape: "level_shift" | "transient_spike" | "transient_dip";
};

/**
 * Change points by binary segmentation. Noise is a robust estimate of
 * day-to-day noise (MAD of first differences / sqrt 2), floored at 1. A split
 * is kept only when the shift exceeds `threshold` standard errors, moves the
 * level by at least minRelChange, and the series jumps at the break (lines
 * fitted on each side differ there by at least jumpShare of the mean shift),
 * so a steady ramp is not reported as a step. Of the passing cuts, the one
 * with the largest jump dates the break.
 */
export function changePoints(
  values: number[],
  { minSegment = 14, threshold = 5, minRelChange = 0.1, jumpShare = 0.25 } = {},
): {
  points: ChangePoint[];
  reason: "too_short" | "constant" | "found" | "none";
} {
  const n = values.length;
  if (n < 2 * minSegment) return { points: [], reason: "too_short" };
  if (values.every((v) => v === values[0]))
    return { points: [], reason: "constant" };
  const diffs = values.slice(1).map((v, i) => v - values[i]);
  const md = median(diffs);
  const noise =
    (1.4826 * median(diffs.map((d) => Math.abs(d - md)))) / Math.SQRT2;
  const sd = Math.max(noise, 1);
  const cuts: number[] = [];
  const split = (i: number, j: number) => {
    if (j - i < 2 * minSegment) return;
    let best: { k: number; jump: number } | null = null;
    for (let k = i + minSegment; k <= j - minSegment; k++) {
      const a = mean(values, i, k);
      const b = mean(values, k, j);
      const t = Math.abs(b - a) / (sd * Math.sqrt(1 / (k - i) + 1 / (j - k)));
      if (t < threshold) continue;
      const rel = a !== 0 ? Math.abs(b - a) / Math.abs(a) : Infinity;
      if (rel < minRelChange) continue;
      const jump = Math.abs(
        fitLine(values, k, j)(k) - fitLine(values, i, k)(k - 1),
      );
      if (jump < jumpShare * Math.abs(b - a)) continue;
      if (!best || jump > best.jump) best = { k, jump };
    }
    if (best) {
      cuts.push(best.k);
      split(i, best.k);
      split(best.k, j);
    }
  };
  split(0, n);
  cuts.sort((a, b) => a - b);
  const bounds = [0, ...cuts, n];
  const points: ChangePoint[] = cuts.map((k, idx) => {
    const a = mean(values, bounds[idx], k);
    const b = mean(values, k, bounds[idx + 2]);
    return {
      index: k,
      beforeMean: round(a, 2),
      afterMean: round(b, 2),
      relChangePct: a ? round((100 * (b - a)) / a) : null,
      shape: "level_shift",
    };
  });
  // A break undone within 3 weeks, back within 20% of the earlier level, is
  // one spike or dip, not two lasting shifts.
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dirA = Math.sign(a.afterMean - a.beforeMean);
    const dirB = Math.sign(b.afterMean - b.beforeMean);
    const net =
      a.beforeMean > 0
        ? (b.afterMean - a.beforeMean) / a.beforeMean
        : b.afterMean === a.beforeMean
          ? 0
          : null;
    if (
      dirA !== 0 &&
      dirA === -dirB &&
      b.index - a.index <= 21 &&
      net !== null &&
      Math.abs(net) <= 0.2
    ) {
      a.shape = b.shape = dirA > 0 ? "transient_spike" : "transient_dip";
      i++;
    }
  }
  return { points, reason: points.length ? "found" : "none" };
}
