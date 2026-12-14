import { sortBy } from "remeda";
import { Ga4Service } from "@/server/features/ga4/services/Ga4Service";
import { Ga4MeasurementHealthService } from "@/server/features/ga4/services/Ga4MeasurementHealthService";
import { Ga4OrganicOverviewService } from "@/server/features/ga4/services/Ga4OrganicOverviewService";
import { Ga4ReportingService } from "@/server/features/ga4/services/Ga4ReportingService";
import {
  compact,
  day,
  fullDay,
  num,
  pct,
} from "@/server/features/reports/blocks/format";
import {
  OTHERS_COLOR,
  SERIES_COLORS,
  Tiles,
  type Part,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import type {
  ChartRead,
  ChartResult,
} from "@/server/features/reports/blocks/chartData";
import {
  empty,
  notConnected,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Google Analytics blocks, read live from Google for each report (free):
 * visits from Google search over the last 28 days against the 28 before.
 */

const NOT_CONNECTED =
  "Connect Google Analytics to show visits and key events from Google.";
const READ_FAILED =
  "Google Analytics couldn't be read. Reconnect Google in the project's settings.";

type Metrics = Record<string, string | number | null> | null;
const metric = (row: Metrics, name: string) => {
  const value = row?.[name];
  return typeof value === "number" ? value : null;
};

async function connected(ctx: ReportContext) {
  return ctx.once("ga4:connection", () =>
    Ga4Service.getConnection(ctx.project.id).catch(() => null),
  );
}

async function readOverview(ctx: ReportContext) {
  return ctx.once("ga4:overview", () =>
    Ga4OrganicOverviewService.getOrganicOverview({ projectId: ctx.project.id }),
  );
}

type Overview = Awaited<ReturnType<typeof readOverview>>;

function base(overview: Overview): Resolved {
  const { startDate, endDate } = overview.request.resolvedDateRange;
  const now = overview.current;
  const then = overview.previous;
  const line = (
    label: string,
    name: string,
    format = (v: number) => num(v),
  ) => {
    const value = metric(now, name);
    const before = metric(then, name);
    return value === null
      ? ""
      : `${label}: ${format(value)}${before !== null ? ` (was ${format(before)})` : ""}.`;
  };
  const sessions = metric(now, "sessions");
  const before = metric(then, "sessions");
  return {
    state: "ready",
    date: `${endDate}T00:00:00Z`,
    facts: [
      `Google Analytics, visits from Google search, ${fullDay(startDate)} to ${fullDay(endDate)}.`,
      line("Visits from Google", "sessions"),
      line("Visitors", "activeUsers"),
      line("Engaged visits rate", "engagementRate", (v) => pct(v)),
      line("Key events", "keyEvents"),
    ].filter(Boolean),
    headline:
      sessions === null
        ? []
        : [
            {
              value: compact(sessions),
              label:
                before !== null
                  ? `visits from Google, ${sessions >= before ? "up" : "down"} from ${compact(before)}`
                  : "visits from Google",
            },
          ],
    method: {
      label: "Google Analytics",
      detail: `Google Analytics · organic search · ${day(startDate)} to ${fullDay(endDate)} vs the period before`,
    },
  };
}

async function withGa4(
  ctx: ReportContext,
  draw: (
    overview: Overview,
    resolved: Resolved,
  ) => Resolved | Promise<Resolved>,
): Promise<Resolved> {
  if (!(await connected(ctx))) return notConnected(NOT_CONNECTED);
  try {
    const overview = await readOverview(ctx);
    return await draw(overview, base(overview));
  } catch (error) {
    console.error("report-block.ga4 failed:", error);
    return notConnected(READ_FAILED);
  }
}

function change(now: number | null, then: number | null, asPct = false) {
  if (now === null || then === null) return undefined;
  if (now === then) return { rest: "Same as the period before" };
  const diff = Math.abs(now - then);
  return {
    lead: asPct
      ? `${now > then ? "+" : "−"}${num(diff * 100, 1)} pts`
      : then > 0
        ? `${now > then ? "+" : "−"}${num((diff / then) * 100)}%`
        : `+${num(diff)}`,
    tone: now > then ? ("up" as const) : ("down" as const),
    rest: "vs period before",
  };
}

export function ga4Kpis(block: ReportBlock, ctx: ReportContext) {
  return withGa4(ctx, (overview, resolved) => {
    const now = overview.current;
    const then = overview.previous;
    const tile = (label: string, name: string, asPct = false): Tile => {
      const value = metric(now, name);
      return {
        label,
        value: value === null ? null : asPct ? pct(value) : compact(value),
        change: change(value, metric(then, name), asPct),
      };
    };
    const all: Record<string, Tile> = {
      sessions: tile("Visits from Google", "sessions"),
      users: tile("Visitors", "activeUsers"),
      engagement: tile("Engaged visits", "engagementRate", true),
      keyEvents: tile("Key events", "keyEvents"),
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["sessions", "users", "engagement", "keyEvents"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return { ...resolved, bare: !block.title, body: <Tiles tiles={tiles} /> };
  });
}

/** Chart kit: sessions by channel or device, all traffic, same 28 days. */
export async function ga4Parts(
  ctx: ReportContext,
  breakdown: "channel" | "device",
): Promise<ChartResult> {
  let chart: ChartRead | null = null;
  const result = await withGa4(ctx, async (_overview, resolved) => {
    const report = await ctx.once(`ga4:${breakdown}`, () =>
      Ga4ReportingService.runReport({
        projectId: ctx.project.id,
        kind:
          breakdown === "channel"
            ? "traffic_acquisition"
            : "audience_breakdown",
        channel: "all",
        limit: 20,
        ...(breakdown === "channel"
          ? { acquisitionBreakdown: "channel_group" as const }
          : { audienceBreakdown: "device" as const }),
      }),
    );
    const key =
      breakdown === "channel" ? "sessionDefaultChannelGroup" : "deviceCategory";
    const rows = sortBy(
      report.rows.flatMap((row) => {
        const label = row[key];
        const sessions = row.sessions;
        return typeof label === "string" && typeof sessions === "number"
          ? [
              {
                label: label.charAt(0).toUpperCase() + label.slice(1),
                value: sessions,
              },
            ]
          : [];
      }),
      [(row) => row.value, "desc"],
    );
    if (rows.length === 0)
      return empty("Google Analytics has no visits for this period.");
    const rest = rows.slice(4).reduce((sum, row) => sum + row.value, 0);
    const parts: Part[] = [
      ...rows
        .slice(0, 4)
        .map((row, i) => ({ ...row, color: SERIES_COLORS[i] ?? OTHERS_COLOR })),
      ...(rest > 0
        ? [{ label: "Others", value: rest, color: OTHERS_COLOR }]
        : []),
    ];
    const { startDate, endDate } = report.request.resolvedDateRange;
    const ready: Resolved = {
      ...resolved,
      facts: [
        ...(resolved.facts ?? []),
        `All visits by ${breakdown}, ${fullDay(startDate)} to ${fullDay(endDate)}: ${parts.map((p) => `${p.label} ${num(p.value)}`).join(", ")}.`,
      ],
    };
    chart = {
      resolved: ready,
      data: {
        shape: "parts",
        rows: [{ label: `${day(startDate)} to ${day(endDate)}`, parts }],
      },
    };
    return ready;
  });
  return chart ?? result;
}

/** Chart kit: visits from Google, engaged visits, key events. */
export async function ga4Funnel(ctx: ReportContext): Promise<ChartResult> {
  let chart: ChartRead | null = null;
  const result = await withGa4(ctx, (overview, resolved) => {
    const steps = [
      {
        label: "Visits from Google",
        value: metric(overview.current, "sessions"),
      },
      {
        label: "Engaged visits",
        value: metric(overview.current, "engagedSessions"),
      },
      { label: "Key events", value: metric(overview.current, "keyEvents") },
    ].flatMap((step) =>
      step.value === null ? [] : [{ label: step.label, value: step.value }],
    );
    if (steps.length < 2)
      return empty("Google Analytics has too little data for this period.");
    chart = { resolved, data: { shape: "funnel", steps } };
    return resolved;
  });
  return chart ?? result;
}

const SETUP_CHECKS: { issue: string; ok: string; bad: string }[] = [
  {
    issue: "no_web_stream",
    ok: "Your website sends data to Google Analytics",
    bad: "No website is sending data to Google Analytics",
  },
  {
    issue: "enhanced_measurement_disabled",
    ok: "Scrolls, clicks and downloads are measured",
    bad: "Scrolls, clicks and downloads aren't measured",
  },
  {
    issue: "site_search_measurement_disabled",
    ok: "Searches on your site are measured",
    bad: "Searches on your site aren't measured",
  },
  {
    issue: "no_key_events_configured",
    ok: "Key events (calls, forms, sales) are set up",
    bad: "No key events (calls, forms, sales) are set up",
  },
];

export async function ga4Setup(
  _block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  if (!(await connected(ctx))) return notConnected(NOT_CONNECTED);
  try {
    const health = await ctx.once("ga4:health", () =>
      Ga4MeasurementHealthService.getMeasurementHealth(ctx.project.id),
    );
    const issues = new Set(health.issues);
    const rows = SETUP_CHECKS.map((check) => ({
      ...check,
      failing: issues.has(check.issue),
    }));
    const passing = rows.filter((row) => !row.failing).length;
    return {
      state: "ready",
      date: ctx.now,
      title: "Google Analytics setup",
      caption: `${passing} of ${rows.length} checks pass`,
      facts: rows.map(
        (row) => `Google Analytics setup: ${row.failing ? row.bad : row.ok}.`,
      ),
      method: {
        label: "Analytics setup",
        detail: `Google Analytics settings · checked ${fullDay(ctx.now)}`,
      },
      body: (
        <div>
          {rows.map((row) => (
            <div className="chk2" key={row.issue}>
              <span className={row.failing ? "bad" : "ok"}>
                {row.failing ? "✕" : "✓"}
              </span>
              <span>{row.failing ? row.bad : row.ok}</span>
              <span />
            </div>
          ))}
        </div>
      ),
    };
  } catch (error) {
    console.error("report-block.ga4_setup failed:", error);
    return notConnected(READ_FAILED);
  }
}
