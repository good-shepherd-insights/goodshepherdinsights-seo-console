import {
  changePoints,
  clickLosses,
  type KeyRow,
} from "@/server/features/analyses/analysisMath";
import {
  dailySeries,
  GA,
  gscBy,
  NO_GA,
  NO_SC,
  percentWord,
  periods,
  RECENT_LIMIT,
  SC,
  SC_LIMIT,
  source,
  span,
  against,
  totalIn,
  LOST_MIN_CLICKS,
} from "@/server/features/analyses/analysisData";
import {
  day,
  fullDay,
  num,
  pathOf,
} from "@/server/features/reports/blocks/format";
import type { AnalysisResult, AnalysisTable } from "@/shared/analyses";

// Why traffic dropped, Weekly report and Sudden changes, from the saved
// daily history.

type Saved = { gsc: string | null; ga4: string | null };
type Ready = Extract<AnalysisResult, { status: "ready" }>;

const SERIES_DAYS = 90;

const position = (row: KeyRow | null) =>
  row?.position == null ? "–" : num(row.position, 1);

function lossTable(
  title: string,
  header: string,
  rows: ReturnType<typeof clickLosses>,
  label: (key: string) => string,
): AnalysisTable {
  return {
    title,
    columns: [
      { header },
      { header: "Clicks before", right: true },
      { header: "Clicks now", right: true },
      { header: "Lost clicks", right: true },
    ],
    rows: rows
      .slice(0, 10)
      .map((row) => [
        label(row.key),
        num(row.before.clicks),
        num(row.after?.clicks ?? 0),
        num(row.lost),
      ]),
    empty: "None lost clicks.",
  };
}

/** Step-downs and step-ups of a daily series, with their dates. */
async function steps(projectId: string, sourceName: "gsc" | "ga4", to: string) {
  const series = await dailySeries(projectId, sourceName, to, SERIES_DAYS);
  const found = changePoints(series.values);
  return {
    series,
    reason: found.reason,
    points: found.points.map((point) => ({
      ...point,
      date: series.dates[point.index],
    })),
  };
}

export async function trafficDrop(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc) return { status: "no_history", message: NO_SC };
  const { current, previous } = periods(saved.gsc, 28);
  const [pagesNow, pagesBefore, queriesNow, queriesBefore, changes] =
    await Promise.all([
      gscBy(projectId, "page", current),
      gscBy(projectId, "page", previous),
      gscBy(projectId, "query", current),
      gscBy(projectId, "query", previous),
      steps(projectId, "gsc", saved.gsc),
    ]);
  const now = totalIn(changes.series, current);
  const before = totalIn(changes.series, previous);
  // A comparison needs the whole 28 days before saved.
  const compared = before.days === 28;
  const byDay = source(
    `${SC}, clicks by day`,
    current,
    compared ? previous : undefined,
  );
  const findings: Ready["findings"] = [];
  findings.push({
    source: byDay,
    text: compared
      ? `Google clicks went from ${num(before.value)} to ${num(now.value)} (${percentWord(now.value, before.value)}); times shown from ${num(before.extra)} to ${num(now.extra)}.`
      : `Google clicks: ${num(now.value)}. The 28 days before aren't saved, so there is nothing to compare them with.`,
  });
  if (compared && now.value >= before.value)
    findings.push({
      source: byDay,
      text: "Clicks did not fall against the 28 days before, so there is no overall drop to explain. The tables still list pages and searches that lost clicks.",
    });
  const stepDowns = changes.points
    .filter((point) => point.afterMean < point.beforeMean)
    .slice(-3);
  const seriesSource = `${SC}, clicks by day, last ${changes.series.dates.length} saved days`;
  for (const point of stepDowns)
    findings.push({
      source: seriesSource,
      text: `Daily clicks stepped down on ${fullDay(point.date)}, from about ${num(point.beforeMean)} to ${num(point.afterMean)} a day${point.shape === "transient_dip" ? ", then came back" : ""}.`,
    });
  const pages = clickLosses(pagesNow, pagesBefore);
  const queries = clickLosses(queriesNow, queriesBefore);
  if (compared && pages.length)
    findings.push({
      source: source(`${SC}, by page`, current, previous),
      text: `Pages that lost the most clicks: ${pages
        .slice(0, 5)
        .map(
          (row) =>
            `${pathOf(row.key)} (−${num(row.lost)}, position ${position(row.before)} to ${position(row.after)})`,
        )
        .join("; ")}.`,
    });
  if (compared && queries.length) {
    const toZero = queries.filter(
      (row) =>
        row.before.clicks >= LOST_MIN_CLICKS && (row.after?.clicks ?? 0) === 0,
    ).length;
    findings.push({
      source: source(`${SC}, by search`, current, previous),
      text: `Searches that lost the most clicks: ${queries
        .slice(0, 5)
        .map((row) => `"${row.key}" (−${num(row.lost)})`)
        .join(
          ", ",
        )}.${toZero ? ` Searches with at least ${LOST_MIN_CLICKS} clicks before that send none now: ${num(toZero)}.` : ""}`,
    });
  }
  const latest = stepDowns.at(-1);
  return {
    status: "ready",
    period: compared ? against(current, previous) : span(current),
    tiles: [
      {
        label: "Clicks change",
        value: compared ? percentWord(now.value, before.value) : "–",
        detail: compared
          ? `${num(now.value)} clicks, was ${num(before.value)}`
          : "The 28 days before aren't saved",
      },
      {
        label: "When it changed",
        value: latest ? day(latest.date) : "No clear step",
        detail: latest
          ? `About ${num(latest.beforeMean)} to ${num(latest.afterMean)} clicks a day`
          : changes.reason === "too_short"
            ? "Fewer than 28 days are saved"
            : `No day stands out in the last ${SERIES_DAYS} days`,
      },
    ],
    findings,
    tables: compared
      ? [
          lossTable("Pages that lost clicks", "Page", pages, pathOf),
          lossTable(
            "Searches that lost clicks",
            "Search",
            queries,
            (key) => key,
          ),
        ]
      : [],
    limits: [
      SC_LIMIT,
      RECENT_LIMIT,
      "Steps are found in the last 90 saved days of clicks; a step in the first or last 14 days can't be dated.",
      "These are leads to check, not a verdict on the cause.",
    ],
  };
}

export async function weekly(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc) return { status: "no_history", message: NO_SC };
  const { current, previous } = periods(saved.gsc, 7);
  const [series, queriesNow, queriesBefore, pagesNow, pagesBefore, ga4] =
    await Promise.all([
      dailySeries(projectId, "gsc", saved.gsc, 14),
      gscBy(projectId, "query", current),
      gscBy(projectId, "query", previous),
      gscBy(projectId, "page", current),
      gscBy(projectId, "page", previous),
      saved.ga4 ? dailySeries(projectId, "ga4", saved.ga4, 14) : null,
    ]);
  const now = totalIn(series, current);
  const before = totalIn(series, previous);
  const scSource = source(`${SC}, clicks by day`, current, previous);
  const tiles: Ready["tiles"] = [
    {
      label: "Google clicks",
      value: num(now.value),
      detail: `was ${num(before.value)} (${percentWord(now.value, before.value)})`,
    },
    {
      label: "Times shown",
      value: num(now.extra),
      detail: `was ${num(before.extra)}`,
    },
  ];
  const findings: Ready["findings"] = [
    {
      source: scSource,
      text: `Google: ${num(now.value)} clicks (${percentWord(now.value, before.value)}) and ${num(now.extra)} times shown (${percentWord(now.extra, before.extra)}) against the week before.`,
    },
  ];
  const gained = clickLosses(queriesBefore, queriesNow)[0];
  const lost = clickLosses(queriesNow, queriesBefore)[0];
  const pageLost = clickLosses(pagesNow, pagesBefore)[0];
  const bySearch = source(`${SC}, by search`, current, previous);
  if (gained)
    findings.push({
      source: bySearch,
      text: `Biggest gain: "${gained.key}" (+${num(gained.lost)} clicks).`,
    });
  if (lost)
    findings.push({
      source: bySearch,
      text: `Biggest loss: "${lost.key}" (−${num(lost.lost)} clicks).`,
    });
  if (pageLost)
    findings.push({
      source: source(`${SC}, by page`, current, previous),
      text: `Page with the biggest loss: ${pathOf(pageLost.key)} (−${num(pageLost.lost)} clicks).`,
    });
  const limits = [SC_LIMIT, RECENT_LIMIT];
  if (before.days < 7)
    limits.push(
      "The week before is only partly saved, so the comparison runs low.",
    );
  if (ga4 && saved.ga4) {
    const ga = periods(saved.ga4, 7);
    const visits = totalIn(ga4, ga.current);
    const visitsBefore = totalIn(ga4, ga.previous);
    tiles.push(
      {
        label: "Visits",
        value: num(visits.value),
        detail: `was ${num(visitsBefore.value)} (${percentWord(visits.value, visitsBefore.value)})`,
      },
      {
        label: "Key events",
        value: num(visits.extra),
        detail: `was ${num(visitsBefore.extra)}`,
      },
    );
    findings.push({
      source: source(
        `${GA}, organic search visits by day`,
        ga.current,
        ga.previous,
      ),
      text: `Google Analytics: ${num(visits.value)} organic search visits (${percentWord(visits.value, visitsBefore.value)}) and ${num(visits.extra)} key events (${percentWord(visits.extra, visitsBefore.extra)}).`,
    });
    if (saved.ga4 !== saved.gsc)
      limits.push(
        "Search Console and Google Analytics weeks end on their own last saved day, so compare each with its own week before.",
      );
  } else limits.push(NO_GA);
  return {
    status: "ready",
    period: against(current, previous),
    tiles,
    findings,
    tables: [],
    limits,
  };
}

export async function suddenChanges(
  projectId: string,
  saved: Saved,
): Promise<AnalysisResult> {
  if (!saved.gsc && !saved.ga4)
    return { status: "no_history", message: `${NO_SC} ${NO_GA}` };
  const sources = [
    saved.gsc
      ? {
          name: "Google clicks",
          data: `${SC}, clicks by day`,
          found: await steps(projectId, "gsc", saved.gsc),
        }
      : null,
    saved.ga4
      ? {
          name: "Visits",
          data: `${GA}, organic search visits by day`,
          found: await steps(projectId, "ga4", saved.ga4),
        }
      : null,
  ].filter((entry) => entry !== null);
  const shapes = {
    level_shift: "Lasting",
    transient_spike: "Spike, then back",
    transient_dip: "Dip, then back",
  };
  const findings: Ready["findings"] = [];
  const rows: string[][] = [];
  for (const { name, data, found } of sources) {
    const { dates } = found.series;
    const range = { from: dates[0] ?? "", to: dates.at(-1) ?? "" };
    if (found.reason === "too_short") {
      findings.push({
        source: source(data, range),
        text: `${name}: fewer than 28 days are saved, too few to find a sudden change.`,
      });
      continue;
    }
    if (found.points.length === 0)
      findings.push({
        source: source(data, range),
        text: `${name}: no day stands out; the daily numbers move within their usual range.`,
      });
    for (const point of found.points) {
      findings.push({
        source: source(data, range),
        text: `${name} ${point.afterMean > point.beforeMean ? "jumped" : "fell"} on ${fullDay(point.date)}, from about ${num(point.beforeMean)} to ${num(point.afterMean)} a day.`,
      });
      rows.push([
        fullDay(point.date),
        name,
        num(point.beforeMean),
        num(point.afterMean),
        point.relChangePct === null
          ? "–"
          : `${point.relChangePct > 0 ? "+" : "−"}${num(Math.abs(point.relChangePct))}%`,
        shapes[point.shape],
      ]);
    }
  }
  return {
    status: "ready",
    period: `Last ${SERIES_DAYS} saved days`,
    tiles: [],
    findings,
    tables: [
      {
        title: "Sudden changes",
        columns: [
          { header: "Day" },
          { header: "Data" },
          { header: "A day before", right: true },
          { header: "A day after", right: true },
          { header: "Change", right: true },
          { header: "Kind" },
        ],
        rows,
        empty: "No sudden changes.",
      },
    ],
    limits: [
      "A change counts when it is far larger than the usual day-to-day noise and lasts at least 14 days, so a change in the first or last 14 days can't be dated.",
      "Holidays and seasons are not adjusted for.",
      ...(saved.gsc ? [] : [NO_SC]),
      ...(saved.ga4 ? [] : [NO_GA]),
    ],
  };
}
