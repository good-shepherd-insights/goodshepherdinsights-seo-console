/* eslint-disable max-lines -- the shared report block kit stays in one file */
import type { ReactNode } from "react";
import { num } from "@/server/features/reports/blocks/format";

/*
 * The pieces every block is drawn with: KPI tiles, tables, legends and the
 * chart kit. Charts are plain SVG (reports run no scripts), one axis, fixed
 * colors, labels in text color. Hover text is the SVG <title> of each mark;
 * values that matter are printed, so the PDF needs no hover.
 */

/** You first, then each competitor in the order Context lists them. */
export const SERIES_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600"];
export const OTHERS_COLOR = "#9a9a9a";
export const STATUS_COLORS = {
  good: "#1f8a4c",
  room: "#d99100",
  fix: "#c8432f",
} as const;
export const SEVERITY_COLORS = {
  critical: "#dc3c3d",
  warning: "#fbb315",
  info: "#257de0",
} as const;
/** Position bands: top 3, 4 to 10, 11 to 20, below 20. */
export const BAND_COLORS = ["#257de0", "#84b9f3", "#fbb315", "#c9ccd2"];
const INK = "#191919";
const MUTED = "#666";
const GRID = "#ececec";

export type Tile = {
  label: string;
  /** Null shows a dash with `missing` under it. */
  value: string | null;
  unit?: string;
  /** The change line; `tone` colors its first part. */
  change?: { lead?: string; tone?: "up" | "down"; rest?: string };
  status?: keyof typeof STATUS_COLORS;
  missing?: string;
  title?: string;
};

export function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className={`kp k${Math.min(Math.max(tiles.length, 2), 4)}`}>
      {tiles.map((tile) => (
        <div className="tile" key={tile.label} title={tile.title}>
          <span className="l">
            {tile.status ? (
              <i
                className="dot"
                style={{ background: STATUS_COLORS[tile.status] }}
              />
            ) : null}
            {tile.label}
          </span>
          <span className="v">
            {tile.value ?? "–"}
            {tile.value !== null && tile.unit ? (
              <small> {tile.unit}</small>
            ) : null}
          </span>
          {tile.value === null ? (
            <span className="s mut">{tile.missing ?? "Not checked"}</span>
          ) : tile.change ? (
            <span className="s">
              {tile.change.lead ? (
                <span className={tile.change.tone ?? undefined}>
                  {tile.change.lead}
                </span>
              ) : null}
              {tile.change.rest ? ` ${tile.change.rest}` : null}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function Legend({
  items,
  dots,
}: {
  items: { label: string; color: string }[];
  dots?: boolean;
}) {
  return (
    <div className="lg">
      {items.map((item) => (
        <span key={item.label}>
          <i
            className={dots ? "dot" : "sw"}
            style={{ background: item.color }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

export const STATUS_LEGEND = [
  { label: "Close to your competitors", color: STATUS_COLORS.good },
  { label: "Room to grow", color: STATUS_COLORS.room },
  { label: "Fix first", color: STATUS_COLORS.fix },
];

type Column<T> = {
  header: string;
  right?: boolean;
  cell: (row: T) => ReactNode;
};

export function Table<T>({
  columns,
  rows,
  me,
}: {
  columns: Column<T>[];
  rows: T[];
  /** Your own row, highlighted. */
  me?: (row: T) => boolean;
}) {
  return (
    <table className="tb">
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.header}
              scope="col"
              className={column.right ? "r" : undefined}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index} className={me?.(row) ? "me" : undefined}>
            {columns.map((column, columnIndex) =>
              columnIndex === 0 ? (
                <th key={column.header} scope="row">
                  {column.cell(row)}
                </th>
              ) : (
                <td
                  key={column.header}
                  className={column.right ? "r" : undefined}
                >
                  {column.cell(row)}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** ↑3 green, ↓1 red, "New", "–". Lower positions are better. */
export function PositionChange({
  from,
  to,
}: {
  from: number | null;
  to: number | null;
}) {
  if (to === null) return <span className="mut">–</span>;
  if (from === null) return <span className="up">New</span>;
  const gain = from - to;
  if (gain === 0) return <span className="mut">same</span>;
  return gain > 0 ? (
    <span className="up">↑{gain}</span>
  ) : (
    <span className="dn">↓{-gain}</span>
  );
}

// ── Chart kit ──────────────────────────────────────────────────────────────

const W = 720;
const svgProps = (label: string, height: number) => ({
  role: "img",
  "aria-label": label,
  width: W,
  height,
  viewBox: `0 0 ${W} ${height}`,
  className: "ch",
});

function niceTicks(min: number, max: number, count = 3) {
  if (min === max) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

export type Series = {
  name: string;
  color: string;
  points: { label: string; value: number | null }[];
};

/** Lines over time. `lowerIsBetter` flips the axis (positions). */
export function LineChart({
  label,
  series,
  lowerIsBetter,
  format = (value: number) => num(value, 1),
  height = 170,
}: {
  label: string;
  series: Series[];
  lowerIsBetter?: boolean;
  format?: (value: number) => string;
  height?: number;
}) {
  const values = series.flatMap((s) =>
    s.points.flatMap((p) => (p.value === null ? [] : [p.value])),
  );
  if (values.length === 0) return null;
  const labels = series[0]?.points.map((p) => p.label) ?? [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = (max - min) * 0.1 || 1;
  const lo = lowerIsBetter ? Math.max(0, min - pad) : Math.max(0, min - pad);
  const hi = max + pad;
  const left = 44;
  const right = series.length > 1 ? 150 : 24;
  const top = 10;
  const bottom = height - 24;
  const x = (i: number) =>
    labels.length <= 1
      ? left
      : left + ((W - left - right) * i) / (labels.length - 1);
  const y = (value: number) => {
    const share = (value - lo) / (hi - lo || 1);
    return lowerIsBetter
      ? top + share * (bottom - top)
      : bottom - share * (bottom - top);
  };
  const ticks = niceTicks(lo, hi);
  const shown = new Set([
    0,
    Math.floor((labels.length - 1) / 2),
    labels.length - 1,
  ]);
  return (
    <svg {...svgProps(label, height)}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={left}
            x2={W - right}
            y1={y(tick)}
            y2={y(tick)}
            stroke={GRID}
          />
          <text
            x={left - 6}
            y={y(tick) + 4}
            textAnchor="end"
            fontSize="11"
            fill={MUTED}
          >
            {format(tick)}
          </text>
        </g>
      ))}
      {labels.map((text, i) =>
        shown.has(i) ? (
          <text
            key={i}
            x={x(i)}
            y={height - 6}
            textAnchor="middle"
            fontSize="11"
            fill={MUTED}
          >
            {text}
          </text>
        ) : null,
      )}
      {series.map((s) => {
        const points = s.points.flatMap((p, i) =>
          p.value === null ? [] : [{ x: x(i), y: y(p.value), p }],
        );
        const last = points.at(-1);
        return (
          <g key={s.name}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth="2"
              points={points.map((pt) => `${pt.x},${pt.y}`).join(" ")}
            />
            {points.map((pt, i) => (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={i === points.length - 1 ? 4 : 2.5}
                fill={s.color}
              >
                <title>{`${s.name} · ${pt.p.label}: ${format(pt.p.value ?? 0)}`}</title>
              </circle>
            ))}
            {last && series.length > 1 ? (
              <text x={last.x + 8} y={last.y + 4} fontSize="11.5" fill={INK}>
                {s.name}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** One value per period; the latest darker. */
export function Columns({
  label,
  values,
  format = (value: number) => num(value),
  colors,
  height = 150,
}: {
  label: string;
  values: { label: string; value: number }[];
  format?: (value: number) => string;
  colors?: string[];
  height?: number;
}) {
  if (values.length === 0) return null;
  const max = Math.max(...values.map((v) => v.value), 1);
  const gap = 6;
  const left = 8;
  const width = (W - left * 2 - gap * (values.length - 1)) / values.length;
  const bottom = height - 22;
  return (
    <svg {...svgProps(label, height)}>
      {values.map((v, i) => {
        const h = Math.max(1, ((bottom - 16) * v.value) / max);
        const color =
          colors?.[i] ?? (i === values.length - 1 ? "#257de0" : "#84b9f3");
        return (
          <g key={i}>
            <rect
              x={left + i * (width + gap)}
              y={bottom - h}
              width={width}
              height={h}
              rx="3"
              fill={color}
            >
              <title>{`${v.label}: ${format(v.value)}`}</title>
            </rect>
            <text
              x={left + i * (width + gap) + width / 2}
              y={bottom - h - 4}
              textAnchor="middle"
              fontSize="10.5"
              fill={INK}
            >
              {format(v.value)}
            </text>
            <text
              x={left + i * (width + gap) + width / 2}
              y={height - 6}
              textAnchor="middle"
              fontSize="11"
              fill={MUTED}
            >
              {v.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** A ranked list, one value each; your row keeps your color. */
export function Bars({
  rows,
  format = (value: number) => num(value),
  labelWidth = 200,
}: {
  rows: { label: string; value: number; color?: string; me?: boolean }[];
  format?: (value: number) => string;
  labelWidth?: number;
}) {
  const max = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
  return (
    <div className="bars" style={{ ["--lw" as string]: `${labelWidth}px` }}>
      {rows.map((row) => (
        <div className="br" key={row.label}>
          <span className="n" title={row.label}>
            {row.me ? <b>{row.label}</b> : row.label}
          </span>
          <span className="trk">
            <i
              style={{
                width: `${(Math.abs(row.value) / max) * 100}%`,
                background:
                  row.color ?? (row.me ? SERIES_COLORS[0] : "#84b9f3"),
              }}
              title={`${row.label}: ${format(row.value)}`}
            />
          </span>
          <span className="v">{format(row.value)}</span>
        </div>
      ))}
    </div>
  );
}

export type Part = { label: string; value: number; color: string };

/** 100% bars, one row each, with a legend. */
export function Stacked({
  rows,
  format = (value: number) => num(value),
}: {
  rows: { label: string; parts: Part[] }[];
  format?: (value: number) => string;
}) {
  const legend =
    rows[0]?.parts.map(({ label, color }) => ({ label, color })) ?? [];
  return (
    <>
      {rows.map((row) => {
        const total = row.parts.reduce((sum, part) => sum + part.value, 0);
        return (
          <div className="srow" key={row.label}>
            <b>{row.label}</b>
            <span className="stk">
              {row.parts
                .filter((part) => part.value > 0)
                .map((part) => (
                  <i
                    key={part.label}
                    style={{
                      flex: `${part.value} 0 0`,
                      background: part.color,
                      color:
                        part.color === BAND_COLORS[0] ||
                        part.color === SERIES_COLORS[0]
                          ? "#fff"
                          : INK,
                    }}
                    title={`${part.label}: ${format(part.value)}${total ? ` (${Math.round((part.value / total) * 100)}%)` : ""}`}
                  >
                    {total && part.value / total >= 0.06
                      ? format(part.value)
                      : ""}
                  </i>
                ))}
            </span>
          </div>
        );
      })}
      <Legend items={legend} />
    </>
  );
}

/** Parts of one whole, up to 4. */
export function Donut({ label, parts }: { label: string; parts: Part[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (total <= 0) return null;
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="dn2">
      <svg
        role="img"
        aria-label={label}
        width="140"
        height="140"
        viewBox="0 0 140 140"
      >
        {parts.map((part) => {
          const length = (part.value / total) * c;
          const el = (
            <circle
              key={part.label}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={part.color}
              strokeWidth="22"
              strokeDasharray={`${Math.max(0, length - 2)} ${c}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            >
              <title>{`${part.label}: ${Math.round((part.value / total) * 100)}%`}</title>
            </circle>
          );
          offset += length;
          return el;
        })}
      </svg>
      <ul>
        {parts.map((part) => (
          <li key={part.label}>
            <i className="sw" style={{ background: part.color }} />
            {part.label} <b>{Math.round((part.value / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** No axis; the end dot is the latest value. */
export function Sparkline({
  values,
  color = SERIES_COLORS[0],
  lowerIsBetter,
}: {
  values: number[];
  color?: string;
  lowerIsBetter?: boolean;
}) {
  if (values.length < 2) return null;
  const w = 90;
  const h = 26;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (value: number) => {
    const share = (value - min) / (max - min || 1);
    return lowerIsBetter ? 3 + share * (h - 6) : h - 3 - share * (h - 6);
  };
  const x = (i: number) => 2 + ((w - 6) * i) / (values.length - 1);
  const last = values.length - 1;
  return (
    <svg
      className="spk"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
      />
      <circle cx={x(last)} cy={y(values[last] ?? 0)} r="2.5" fill={color} />
    </svg>
  );
}

/** A matrix of counts in one blue, light to dark. */
export function Heatmap({
  label,
  rows,
  columns,
  cells,
  max,
  format = (value: number) => num(value),
}: {
  label: string;
  rows: string[];
  columns: string[];
  cells: (number | null)[][];
  max: number;
  format?: (value: number) => string;
}) {
  const shade = (value: number) => {
    const share = max ? value / max : 0;
    if (share === 0) return "#eef4fd";
    if (share < 0.34) return "#b6d5f8";
    if (share < 0.67) return "#6aabf1";
    return "#257de0";
  };
  return (
    <table className="tb hm" aria-label={label}>
      <thead>
        <tr>
          <th scope="col" />
          {columns.map((column) => (
            <th key={column} scope="col" className="c">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={row}>
            <th scope="row">{row}</th>
            {columns.map((column, c) => {
              const value = cells[r]?.[c] ?? null;
              return (
                <td key={column} className="c">
                  {value === null ? (
                    <span className="mut">–</span>
                  ) : (
                    <i
                      className="cell"
                      style={{
                        background: shade(value),
                        color: value / (max || 1) >= 0.67 ? "#fff" : INK,
                      }}
                      title={`${row} · ${column}: ${format(value)}`}
                    >
                      {format(value)}
                    </i>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Ring = then, filled dot = now. */
export function BeforeAfter({
  label,
  rows,
  max,
  thenLabel,
  nowLabel,
  format = (value: number) => num(value),
}: {
  label: string;
  rows: { label: string; before: number | null; after: number | null }[];
  max: number;
  thenLabel: string;
  nowLabel: string;
  format?: (value: number) => string;
}) {
  const left = 200;
  const right = 60;
  const rowH = 30;
  const height = rows.length * rowH + 16;
  const x = (value: number) => left + ((W - left - right) * value) / (max || 1);
  return (
    <>
      <svg {...svgProps(label, height)}>
        {rows.map((row, i) => {
          const y = 14 + i * rowH;
          return (
            <g key={row.label}>
              <text
                x={left - 12}
                y={y + 4}
                textAnchor="end"
                fontSize="12"
                fill={INK}
              >
                {row.label}
              </text>
              <line x1={left} x2={W - right} y1={y} y2={y} stroke={GRID} />
              {row.before !== null && row.after !== null ? (
                <line
                  x1={x(row.before)}
                  x2={x(row.after)}
                  y1={y}
                  y2={y}
                  stroke="#84b9f3"
                  strokeWidth="3"
                />
              ) : null}
              {row.before !== null ? (
                <circle
                  cx={x(row.before)}
                  cy={y}
                  r="5"
                  fill="#fff"
                  stroke="#257de0"
                  strokeWidth="2"
                >
                  <title>{`${thenLabel}: ${format(row.before)}`}</title>
                </circle>
              ) : null}
              {row.after !== null ? (
                <circle cx={x(row.after)} cy={y} r="5" fill="#257de0">
                  <title>{`${nowLabel}: ${format(row.after)}`}</title>
                </circle>
              ) : null}
              {row.after !== null ? (
                <text
                  x={W - right + 10}
                  y={y + 4}
                  fontSize="12"
                  fontWeight="600"
                  fill={INK}
                >
                  {format(row.after)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <p className="cap">
        Ring = {thenLabel}, filled dot = {nowLabel}.
      </p>
    </>
  );
}

/** Slope from then to now. Positions: lower is better and drawn higher. */
export function Movement({
  label,
  rows,
  thenLabel,
  nowLabel,
  lowerIsBetter = true,
  line,
}: {
  label: string;
  rows: { label: string; from: number; to: number }[];
  thenLabel: string;
  nowLabel: string;
  lowerIsBetter?: boolean;
  /** A dashed reference line, such as where page 1 ends. */
  line?: { value: number; label: string };
}) {
  if (rows.length === 0) return null;
  const values = rows.flatMap((row) => [row.from, row.to]);
  if (line) values.push(line.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const height = Math.max(160, rows.length * 26 + 50);
  const top = 26;
  const bottom = height - 14;
  const y = (value: number) => {
    const share = (value - min) / (max - min || 1);
    return lowerIsBetter
      ? top + share * (bottom - top)
      : bottom - share * (bottom - top);
  };
  const x1 = 250;
  const x2 = 470;
  const better = (row: { from: number; to: number }) =>
    lowerIsBetter ? row.to < row.from : row.to > row.from;
  return (
    <>
      <svg {...svgProps(label, height)}>
        <text x={x1} y="12" textAnchor="middle" fontSize="11.5" fill={MUTED}>
          {thenLabel}
        </text>
        <text x={x2} y="12" textAnchor="middle" fontSize="11.5" fill={MUTED}>
          {nowLabel}
        </text>
        {line ? (
          <>
            <line
              x1={x1}
              x2={x2}
              y1={y(line.value)}
              y2={y(line.value)}
              stroke="#9a9a9a"
              strokeDasharray="3 3"
            />
            <text x={x2 + 8} y={y(line.value) + 4} fontSize="10.5" fill={MUTED}>
              {line.label}
            </text>
          </>
        ) : null}
        {rows.map((row) => {
          const color = better(row) ? STATUS_COLORS.good : STATUS_COLORS.fix;
          return (
            <g key={row.label}>
              <line
                x1={x1}
                x2={x2}
                y1={y(row.from)}
                y2={y(row.to)}
                stroke={color}
                strokeWidth="2"
              />
              <circle cx={x1} cy={y(row.from)} r="4" fill={color} />
              <circle cx={x2} cy={y(row.to)} r="4" fill={color}>
                <title>{`${row.label}: ${num(row.from, 1)} → ${num(row.to, 1)}`}</title>
              </circle>
              <text
                x={x1 - 10}
                y={y(row.from) + 4}
                textAnchor="end"
                fontSize="11.5"
                fill={INK}
              >
                {`${row.label}  ${num(row.from, 1)}`}
              </text>
              <text
                x={x2 + 10}
                y={y(row.to) + 4}
                fontSize="11.5"
                fontWeight="600"
                fill={INK}
              >
                {num(row.to, 1)}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend
        items={[
          { label: "Moved up", color: STATUS_COLORS.good },
          { label: "Moved down", color: STATUS_COLORS.fix },
        ]}
      />
    </>
  );
}

/** Steps that narrow. */
export function Funnel({
  steps,
}: {
  steps: { label: string; value: number; note?: string }[];
}) {
  const max = Math.max(...steps.map((step) => step.value), 1);
  return (
    <div className="fun">
      {steps.map((step) => (
        <div key={step.label} className="fs">
          <span className="n">{step.label}</span>
          <span className="trk">
            <i
              style={{ width: `${(step.value / max) * 100}%` }}
              title={`${step.label}: ${num(step.value)}`}
            />
          </span>
          <span className="v">
            {num(step.value)}
            {step.note ? <small> {step.note}</small> : null}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Values spread over buckets, as colored columns. */
export function Distribution({
  label,
  buckets,
}: {
  label: string;
  buckets: { label: string; count: number; color: string }[];
}) {
  return (
    <>
      <Columns
        label={label}
        values={buckets.map((b) => ({ label: b.label, value: b.count }))}
        colors={buckets.map((b) => b.color)}
        height={130}
      />
    </>
  );
}
