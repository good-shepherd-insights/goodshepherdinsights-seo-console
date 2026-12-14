/* eslint-disable max-lines -- the local SEO source keeps its reader and block bodies together */
import { sortBy } from "remeda";
import { getKeywords as getLocalKeywords } from "@/server/features/local-seo/repositories/localKeywordQueries";
import { LocalSeoService } from "@/server/features/local-seo/services/LocalSeoService";
import {
  average,
  day,
  daysBetween,
  fullDay,
  num,
} from "@/server/features/reports/blocks/format";
import {
  Bars,
  Legend,
  Movement,
  OTHERS_COLOR,
  SERIES_COLORS,
  STATUS_COLORS,
  Table,
  Tiles,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { LocalScanStatus } from "@/shared/local-seo";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Google Maps blocks: local_rank_trackers, their checks, scans, points and
 * the businesses found at each point. Reads stored scans only.
 */

const DEPTH = 20;
const KM_PER_MILE = 1.609344;

type Detail = Awaited<ReturnType<typeof LocalSeoService.getTracker>>;
type Check = Detail["checks"][number];
type Scan = Detail["scans"][number];

const finished = (check: Check) =>
  Boolean(check.completedAt) &&
  (check.status === LocalScanStatus.Completed ||
    check.status === LocalScanStatus.Partial);

type LocalData = {
  detail: Detail;
  keywords: Map<string, string>;
  current: Check;
  previous: Check | null;
  failedNote: string | null;
  scansOf: (check: Check) => Scan[];
};

async function readTrackers(ctx: ReportContext) {
  return ctx.once("local:trackers", async () => {
    const trackers = await LocalSeoService.listTrackers(ctx.project.id);
    return Promise.all(
      trackers.map((tracker) =>
        LocalSeoService.getTracker(ctx.project.id, tracker.id),
      ),
    );
  });
}

async function readLocal(ctx: ReportContext): Promise<LocalData | null> {
  const details = await readTrackers(ctx);
  const withCheck = sortBy(
    details.flatMap((detail) => {
      const current = detail.checks.find(finished);
      return current?.completedAt
        ? [{ detail, current, at: current.completedAt }]
        : [];
    }),
    [(entry) => entry.at, "desc"],
  )[0];
  if (!withCheck) return null;
  const { detail, current } = withCheck;
  const older = detail.checks.filter(
    (check) => finished(check) && check.id !== current.id,
  );
  const newestAny = detail.checks[0];
  const keywords = new Map(
    (
      await ctx.once(`local:keywords:${detail.tracker.id}`, () =>
        getLocalKeywords(detail.tracker.id, true),
      )
    ).map((keyword) => [keyword.id, keyword.keyword]),
  );
  return {
    detail,
    keywords,
    current,
    previous:
      older.find(
        (check) => (check.completedAt ?? "") < (current.completedAt ?? ""),
      ) ?? null,
    failedNote:
      newestAny &&
      newestAny.status === LocalScanStatus.Failed &&
      newestAny.id !== current.id
        ? `The ${day(newestAny.createdAt)} check failed. Showing ${day(current.completedAt)}.`
        : null,
    scansOf: (check) =>
      detail.scans.filter((scan) => scan.checkId === check.id),
  };
}

const miles = (km: number) => num(km / KM_PER_MILE, 1);

function area(data: LocalData) {
  const t = data.detail.tracker;
  const span = t.spacingKm * (t.gridSize - 1);
  return `${t.gridSize ** 2} points across ${miles(span)} mi`;
}

function base(data: LocalData, ctx: ReportContext): Resolved {
  const scans = data.scansOf(data.current);
  const before = data.previous ? data.scansOf(data.previous) : [];
  const facts = [
    `Google Maps (Local SEO) for ${data.detail.tracker.title}${data.detail.tracker.address ? `, ${data.detail.tracker.address}` : ""}: ${area(data)}, check of ${fullDay(data.current.completedAt)}${data.previous ? `, compared with ${fullDay(data.previous.completedAt)}` : ""}.`,
    ...scans.map((scan) => {
      const keyword = data.keywords.get(scan.keywordId) ?? "";
      const then = before.find((b) => b.keywordId === scan.keywordId)?.summary;
      const s = scan.summary;
      return `"${keyword}": average rank ${s?.averageRank ?? "–"}${then?.averageRank != null ? ` (was ${then.averageRank})` : ""}, in the top 3 at ${s?.top3 ?? 0} of ${s?.completed ?? 0} points${then ? ` (was ${then.top3})` : ""}, found at ${s?.found ?? 0} of ${s?.completed ?? 0}.`;
    }),
  ];
  const stale = daysBetween(data.current.completedAt ?? ctx.now, ctx.now) > 35;
  const first = scans[0]?.summary;
  return {
    state: data.failedNote ? "failed" : stale ? "stale" : "ready",
    date: data.current.completedAt,
    note: data.failedNote ?? undefined,
    facts,
    headline: first
      ? [
          {
            value: `${first.top3} of ${first.completed}`,
            label: `Google Maps spots in the top 3 for “${data.keywords.get(scans[0]?.keywordId ?? "") ?? ""}”`,
          },
        ]
      : [],
    method: {
      label: "Google Maps",
      detail: `Local SEO grid · ${area(data)} · ${fullDay(data.current.completedAt)}`,
    },
  };
}

const NO_LOCAL =
  "No Google Maps check yet. Track your business and Waypoint checks where it shows around you.";

function pickScan(data: LocalData, block: ReportBlock, check: Check) {
  const scans = data.scansOf(check);
  const wanted = block.options?.keyword?.trim().toLowerCase();
  return (
    (wanted
      ? scans.find(
          (scan) => data.keywords.get(scan.keywordId)?.toLowerCase() === wanted,
        )
      : undefined) ?? scans[0]
  );
}

const GRID_COLORS = {
  top3: STATUS_COLORS.good,
  top10: STATUS_COLORS.room,
  top20: STATUS_COLORS.fix,
  none: OTHERS_COLOR,
};

function rankColor(rank: number | null) {
  if (rank === null) return GRID_COLORS.none;
  if (rank <= 3) return GRID_COLORS.top3;
  if (rank <= 10) return GRID_COLORS.top10;
  return GRID_COLORS.top20;
}

function GridMap({
  points,
  size,
  label,
}: {
  points: { row: number; col: number; rank: number | null }[];
  size: number;
  label: string;
}) {
  const cell = Math.min(40, Math.floor(280 / size));
  const r = cell / 2 - 3;
  const w = cell * size;
  const center = Math.floor(size / 2);
  return (
    <svg
      role="img"
      aria-label={label}
      width={w}
      height={w}
      viewBox={`0 0 ${w} ${w}`}
      className="ch"
      style={{ maxWidth: 280 }}
    >
      {points.map((point) => {
        const cx = point.col * cell + cell / 2;
        const cy = point.row * cell + cell / 2;
        const me = point.row === center && point.col === center;
        return (
          <g key={`${point.row}-${point.col}`}>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill={rankColor(point.rank)}
              stroke={me ? "#191919" : "none"}
              strokeWidth={me ? 2 : 0}
            >
              <title>
                {point.rank === null
                  ? `Not in the top ${DEPTH}`
                  : `Rank ${point.rank}`}
              </title>
            </circle>
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fontSize={cell >= 32 ? 11 : 9}
              fontWeight="600"
              fill="#fff"
            >
              {point.rank === null ? "–" : point.rank}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const GRID_LEGEND = [
  { label: "Top 3", color: GRID_COLORS.top3 },
  { label: "4 to 10", color: GRID_COLORS.top10 },
  { label: "11 to 20", color: GRID_COLORS.top20 },
  { label: `Not in top ${DEPTH}`, color: GRID_COLORS.none },
];

async function withLocal(
  block: ReportBlock,
  ctx: ReportContext,
  draw: (data: LocalData, resolved: Resolved) => Promise<Resolved> | Resolved,
): Promise<Resolved> {
  const data = await readLocal(ctx);
  if (!data) return empty(NO_LOCAL);
  return draw(data, base(data, ctx));
}

const scanDetail = (ctx: ReportContext, scanId: string) =>
  ctx.once(`local:scan:${scanId}`, () =>
    LocalSeoService.getScan(ctx.project.id, scanId),
  );

export function localGrid(block: ReportBlock, ctx: ReportContext) {
  return withLocal(block, ctx, async (data, resolved) => {
    const scan = pickScan(data, block, data.current);
    if (!scan) return empty("This check has no keyword scans.");
    const { points } = await scanDetail(ctx, scan.id);
    const keyword = data.keywords.get(scan.keywordId) ?? "";
    const t = data.detail.tracker;
    return {
      ...resolved,
      title: `“${keyword}”`,
      caption: `${area(data)} · ${day(data.current.completedAt)}`,
      body: (
        <>
          <GridMap
            label={`Rank grid for ${keyword}`}
            size={t.gridSize}
            points={points}
          />
          <Legend items={GRID_LEGEND} />
          <p className="cap">Ringed point is the business.</p>
        </>
      ),
    };
  });
}

export function localKpis(block: ReportBlock, ctx: ReportContext) {
  return withLocal(block, ctx, (data, resolved) => {
    const scan = pickScan(data, block, data.current);
    const then = data.previous
      ? pickScan(data, block, data.previous)
      : undefined;
    const s = scan?.summary;
    if (!scan || !s) return empty("This check has no keyword scans.");
    const p = then?.summary;
    const all: Record<string, Tile> = {
      average: {
        label: "Average rank",
        value: s.averageRank === null ? null : num(s.averageRank, 1),
        missing: `Not in the top ${DEPTH}`,
        change:
          s.averageRank !== null &&
          p?.averageRank != null &&
          s.averageRank !== p.averageRank
            ? {
                lead: `${num(Math.abs(p.averageRank - s.averageRank), 1)} ${s.averageRank < p.averageRank ? "better" : "worse"}`,
                tone: s.averageRank < p.averageRank ? "up" : "down",
                rest: `than ${num(p.averageRank, 1)}`,
              }
            : undefined,
      },
      top3: {
        label: "In the top 3",
        value: s.top3Percent === null ? null : `${s.top3Percent}%`,
        change: {
          rest: `${num(s.top3)} of ${num(s.completed)} points${p ? `, was ${num(p.top3)}` : ""}`,
        },
      },
      found: {
        label: "Found",
        value: num(s.found),
        unit: `of ${num(s.completed)}`,
        change: {
          rest: `in the top ${DEPTH}${p ? `, was ${num(p.found)}` : ""}`,
        },
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["average", "top3", "found"];
    return {
      ...resolved,
      bare: !block.title,
      body: (
        <Tiles tiles={keys.flatMap((key) => (all[key] ? [all[key]] : []))} />
      ),
    };
  });
}

export function localTable(block: ReportBlock, ctx: ReportContext) {
  return withLocal(block, ctx, (data, resolved) => {
    const scans = data.scansOf(data.current);
    if (scans.length === 0) return empty("This check has no keyword scans.");
    const limit = block.options?.limit ?? 20;
    return {
      ...resolved,
      title: "Keywords on Google Maps",
      caption: `${area(data)} · ${day(data.current.completedAt)}`,
      splits: true,
      body: (
        <Table
          rows={scans.slice(0, limit)}
          columns={[
            {
              header: "Keyword",
              cell: (scan) => data.keywords.get(scan.keywordId) ?? "",
            },
            {
              header: "Avg rank",
              right: true,
              cell: (scan) =>
                scan.summary?.averageRank == null
                  ? "–"
                  : num(scan.summary.averageRank, 1),
            },
            {
              header: "Top 3",
              right: true,
              cell: (scan) =>
                scan.summary?.top3Percent == null
                  ? "–"
                  : `${scan.summary.top3Percent}%`,
            },
            {
              header: "Found",
              right: true,
              cell: (scan) =>
                `${num(scan.summary?.found ?? 0)}/${num(scan.summary?.completed ?? 0)}`,
            },
          ]}
        />
      ),
    };
  });
}

/** Businesses across one scan's points: average rank, rating, reviews. */
async function scanBusinesses(ctx: ReportContext, data: LocalData, scan: Scan) {
  const { results } = await scanDetail(ctx, scan.id);
  const t = data.detail.tracker;
  const own = (r: { cid: string | null; placeId: string | null }) =>
    Boolean(
      (t.cid && r.cid === t.cid) || (t.placeId && r.placeId === t.placeId),
    );
  const map = new Map<
    string,
    {
      title: string;
      ranks: number[];
      rating: number | null;
      reviews: number | null;
      me: boolean;
    }
  >();
  for (const result of results) {
    const entry = map.get(result.id) ?? {
      title: result.title,
      ranks: [],
      rating: result.rating,
      reviews: result.reviews,
      me: own(result),
    };
    if (result.rank !== null) entry.ranks.push(result.rank);
    map.set(result.id, entry);
  }
  return sortBy(
    [...map.values()].map((b) => ({
      ...b,
      avg: average(b.ranks),
      seen: b.ranks.length,
    })),
    [(b) => b.seen, "desc"],
    [(b) => b.avg ?? 99, "asc"],
  );
}

export function localCompetitors(block: ReportBlock, ctx: ReportContext) {
  return withLocal(block, ctx, async (data, resolved) => {
    const scan = pickScan(data, block, data.current);
    if (!scan) return empty("This check has no keyword scans.");
    const all = await scanBusinesses(ctx, data, scan);
    const limit = block.options?.limit ?? 6;
    const top = all.slice(0, limit);
    const mine = all.find((b) => b.me);
    const rows = mine && !top.includes(mine) ? [...top, mine] : top;
    const keyword = data.keywords.get(scan.keywordId) ?? "";
    return {
      ...resolved,
      title: "Who shows up instead",
      caption: `“${keyword}” · ${day(data.current.completedAt)}`,
      facts: [
        ...(resolved.facts ?? []),
        ...rows.map(
          (b) =>
            `${b.title}${b.me ? " (you)" : ""}: ${b.rating ?? "–"} stars, ${b.reviews ?? "–"} reviews, average Maps rank ${b.avg === null ? "–" : num(b.avg, 1)} for "${keyword}".`,
        ),
      ],
      body: (
        <Table
          rows={rows}
          me={(b) => b.me}
          columns={[
            { header: "Business", cell: (b) => b.title },
            {
              header: "Rating",
              right: true,
              cell: (b) => (b.rating === null ? "–" : num(b.rating, 1)),
            },
            {
              header: "Reviews",
              right: true,
              cell: (b) => (b.reviews === null ? "–" : num(b.reviews)),
            },
            {
              header: "Avg rank",
              right: true,
              cell: (b) => (b.avg === null ? "–" : num(b.avg, 1)),
            },
          ]}
        />
      ),
    };
  });
}

export function businessCard(block: ReportBlock, ctx: ReportContext) {
  return withLocal(block, ctx, async (data, resolved) => {
    const t = data.detail.tracker;
    const scan = data.scansOf(data.current)[0];
    const mine = scan
      ? (await scanBusinesses(ctx, data, scan)).find((b) => b.me)
      : undefined;
    return {
      ...resolved,
      bare: true,
      body: (
        <div className="card">
          <div>
            <h4>{t.title}</h4>
            {t.address ? <p className="m">{t.address}</p> : null}
            {mine ? (
              <p>
                {mine.rating === null ? "–" : num(mine.rating, 1)} stars ·{" "}
                {mine.reviews === null ? "–" : num(mine.reviews)} reviews
              </p>
            ) : null}
          </div>
          <div className="m" style={{ textAlign: "right" }}>
            Tracked area
            <br />
            <b style={{ color: "#191919" }}>{area(data)}</b>
            <br />
            {data.detail.keywords.length} keywords · last check{" "}
            {day(data.current.completedAt)}
          </div>
        </div>
      ),
    };
  });
}

export async function businessesTable(
  _block: ReportBlock,
  ctx: ReportContext,
): Promise<Resolved> {
  const details = await readTrackers(ctx);
  const rows = details.flatMap((detail) => {
    const check = detail.checks.find(finished);
    if (!check) return [];
    const scans = detail.scans.filter((scan) => scan.checkId === check.id);
    const avg = average(
      scans.flatMap((s) =>
        s.summary?.averageRank == null ? [] : [s.summary.averageRank],
      ),
    );
    const t = detail.tracker;
    return [
      {
        title: t.title,
        address: t.address,
        area: `${t.gridSize ** 2} points · ${miles(t.spacingKm * (t.gridSize - 1))} mi`,
        keywords: detail.keywords.length,
        avg,
        at: check.completedAt,
      },
    ];
  });
  if (rows.length === 0) return empty(NO_LOCAL);
  return {
    state: "ready",
    title: "Tracked businesses",
    date: sortBy(rows, [(r) => r.at ?? "", "desc"])[0]?.at,
    body: (
      <Table
        rows={rows}
        columns={[
          { header: "Business", cell: (r) => r.title },
          { header: "Area", cell: (r) => r.area },
          { header: "Keywords", right: true, cell: (r) => num(r.keywords) },
          {
            header: "Avg rank",
            right: true,
            cell: (r) => (r.avg === null ? "–" : num(r.avg, 1)),
          },
          { header: "Last check", right: true, cell: (r) => day(r.at) },
        ]}
      />
    ),
  };
}

/** Chart kit: average Maps rank per keyword, then vs now. */
export async function localMovementChart(ctx: ReportContext) {
  const data = await readLocal(ctx);
  if (!data?.previous) return null;
  const previous = data.previous;
  const rows = data.scansOf(data.current).flatMap((scan) => {
    const then = data
      .scansOf(previous)
      .find((s) => s.keywordId === scan.keywordId)?.summary?.averageRank;
    const now = scan.summary?.averageRank;
    return then != null && now != null
      ? [
          {
            label: data.keywords.get(scan.keywordId) ?? "",
            from: then,
            to: now,
          },
        ]
      : [];
  });
  if (rows.length === 0) return null;
  return {
    resolved: base(data, ctx),
    body: (
      <Movement
        label="Google Maps average rank"
        rows={rows.slice(0, 8)}
        thenLabel={day(previous.completedAt)}
        nowLabel={day(data.current.completedAt)}
      />
    ),
  };
}

/** Chart kit: Google reviews, you and the businesses that show most. */
export async function localReviewsChart(ctx: ReportContext) {
  const data = await readLocal(ctx);
  const scan = data?.scansOf(data.current)[0];
  if (!data || !scan) return null;
  const all = (await scanBusinesses(ctx, data, scan)).filter(
    (b) => b.reviews !== null,
  );
  const rivals = all.filter((b) => !b.me).slice(0, 3);
  const mine = all.find((b) => b.me);
  const rows = sortBy(
    [
      ...(mine
        ? [
            {
              label: mine.title,
              value: mine.reviews ?? 0,
              color: SERIES_COLORS[0],
              me: true,
            },
          ]
        : []),
      ...rivals.map((b, i) => ({
        label: b.title,
        value: b.reviews ?? 0,
        color: SERIES_COLORS[i + 1],
      })),
    ],
    [(r) => r.value, "desc"],
  );
  if (rows.length === 0) return null;
  return { resolved: base(data, ctx), body: <Bars rows={rows} /> };
}
