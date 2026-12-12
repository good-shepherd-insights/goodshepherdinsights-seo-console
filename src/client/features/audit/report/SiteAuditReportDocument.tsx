/* eslint-disable max-lines, max-lines-per-function -- the printable audit report is one document */
import type { CSSProperties, ReactNode } from "react";
import { sort } from "remeda";
import { Sheet, SheetBrand } from "@/client/components/PrintDocument";
import { SECONDARY_DOMAIN } from "@/shared/branding";
import {
  ISSUE_SEVERITY_ORDER,
  getIssueDescriptor,
  type IssueSeverity,
} from "@/shared/audit-issues";
import type { getAuditReportDocument } from "@/serverFunctions/auditReport";

type SiteAuditReportData = Awaited<
  ReturnType<typeof getAuditReportDocument>
>;
type Page = SiteAuditReportData["pages"][number];

const SEVERITIES: IssueSeverity[] = ["critical", "warning", "info"];
const SEVC: Record<IssueSeverity, string> = {
  critical: "#dc3c3d",
  warning: "#fbb315",
  info: "#257de0",
};
const SEVL: Record<IssueSeverity, string> = {
  critical: "Serious",
  warning: "Warning",
  info: "Minor",
};
const TONE = { good: "#0aac23", warn: "#fbb315", bad: "#dc3c3d" } as const;
const WORD = { good: "Good", warn: "Needs work", bad: "Poor" } as const;
const PHONE = "#257de0";
const COMPUTER = "#f47230";

const tone = (score: number) =>
  score >= 90 ? "good" : score >= 50 ? "warn" : "bad";
const titleOf = (type: string) => getIssueDescriptor(type)?.title ?? type;
const severityOf = (type: string, fallback: IssueSeverity) =>
  getIssueDescriptor(type)?.severity ?? fallback;
const pathOf = (url: string) => {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || "/";
  } catch {
    return url;
  }
};
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const average = (values: number[]) =>
  values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : null;
const isOk = (page: Page) =>
  page.fetchClass === "ok" &&
  page.statusCode !== null &&
  page.statusCode >= 200 &&
  page.statusCode < 300;

/** One issue's stored details, in a few words for the issue log. */
function detailText(json: string | null) {
  if (!json) return "";
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return "";
  }
  if (!value || typeof value !== "object") return "";
  const entries: [string, unknown][] = Object.entries(value);
  const read = (key: string) => entries.find(([name]) => name === key)?.[1];
  const status = read("statusCode") ?? read("targetStatus");
  const target = read("targetUrl");
  const others = read("otherUrls");
  if (typeof target === "string")
    return `Links to ${pathOf(target)}${typeof status === "number" ? ` (${status})` : ""}`;
  if (Array.isArray(others) && others.length)
    return `Same as ${others
      .slice(0, 2)
      .map((url) => (typeof url === "string" ? pathOf(url) : ""))
      .join(", ")}${others.length > 2 ? ` and ${others.length - 2} more` : ""}`;
  if (typeof status === "number") return `Status ${status}`;
  return entries
    .filter(([, item]) => ["string", "number", "boolean"].includes(typeof item))
    .slice(0, 3)
    .map(([key, item]) => `${key}: ${String(item)}`)
    .join(" · ")
    .slice(0, 120);
}

function Bar({
  name,
  value,
  max,
  color,
  label,
}: {
  name: ReactNode;
  value: number;
  max: number;
  color: string;
  label?: ReactNode;
}) {
  const width = max === 0 ? 0 : Math.max((value / max) * 100, value ? 0.8 : 0);
  return (
    <>
      <span className="n">{name}</span>
      <span className="trk">
        <i style={{ width: `${width.toFixed(1)}%`, background: color }} />
      </span>
      <span className="v">{label ?? value.toLocaleString("en-US")}</span>
    </>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="lg">
      {items.map(([label, color]) => (
        <span key={label}>
          <i className="sw" style={{ background: color }} />
          {label}
        </span>
      ))}
    </div>
  );
}

const SeverityLegend = () => (
  <Legend items={SEVERITIES.map((s) => [SEVL[s], SEVC[s]])} />
);

function Tile({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="tile">
      <span className="l">{label}</span>
      <span className="v">{value}</span>
      {sub ? <span className="s">{sub}</span> : null}
    </div>
  );
}

function Table({
  heads,
  rows,
}: {
  /** "~" first marks a right-aligned column. */
  heads: [string, string][];
  rows: ReactNode[][];
}) {
  const right = heads.map(([head]) => head.startsWith("~"));
  return (
    <table className="tb">
      <thead>
        <tr>
          {heads.map(([head, width], index) => (
            <th
              key={head}
              scope="col"
              style={{ width }}
              className={right[index] ? "r" : undefined}
            >
              {head.replace(/^~/, "")}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((cell, index) =>
              index === 0 ? (
                <th key={index} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={index} className={right[index] ? "r" : undefined}>
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const dash = <span className="mut">–</span>;

/**
 * The Site audit report as US Letter pages, from the stored audit only: the
 * same pages show in the app and print to PDF.
 */
const pagesTotal = (rows: { pages: number }[]) =>
  rows.reduce((total, row) => total + row.pages, 0);

const scoreBar = (value: number, color: string) => (
  <span className="trk" style={{ height: 12 }}>
    <i style={{ width: `${value}%`, background: color }} />
    <b
      style={{
        position: "absolute",
        left: "50%",
        top: -3,
        bottom: -3,
        borderLeft: "1px dashed #b5b5b5",
      }}
    />
    <b
      style={{
        position: "absolute",
        left: "90%",
        top: -3,
        bottom: -3,
        borderLeft: "1px dashed #b5b5b5",
      }}
    />
  </span>
);

const lengthCell = (value: string | null, low: number, high: number) =>
  !value ? (
    <span className="wrn">none</span>
  ) : value.length < low || value.length > high ? (
    <span className="wrn">{value.length}</span>
  ) : (
    value.length
  );
const yesNo = (value: boolean | null, flag = true) =>
  value ? "Yes" : flag ? <span className="wrn">No</span> : "No";

const orZero = (value: number | null) => value ?? 0;

export function SiteAuditReportDocument({
  data,
  businessName,
}: {
  data: SiteAuditReportData;
  businessName: string;
}) {
  const { audit, overview, pages, issues, lighthouse, speed } = data;
  const host = hostOf(audit.startUrl);
  const auditDay = longDay(audit.startedAt);
  const previousDay = data.previousStartedAt
    ? longDay(data.previousStartedAt)
    : null;

  // Issue types, the most serious first, then the most pages.
  const types = sort(
    overview.issueTypes.map((row) => ({
      type: row.issueType,
      severity: severityOf(row.issueType, row.severity),
      pages: row.pages,
    })),
    (a, b) =>
      ISSUE_SEVERITY_ORDER[a.severity] - ISSUE_SEVERITY_ORDER[b.severity] ||
      b.pages - a.pages,
  );
  const bySeverity = (severity: IssueSeverity) =>
    types.filter((row) => row.severity === severity);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- built from every key of SEVERITIES
  const instances = Object.fromEntries(
    SEVERITIES.map((s) => [
      s,
      bySeverity(s).reduce((total, row) => total + row.pages, 0),
    ]),
  ) as Record<IssueSeverity, number>;
  const totalIssues = SEVERITIES.reduce((t, s) => t + instances[s], 0);
  const pagesWith = (severity: IssueSeverity | null) =>
    new Set(
      issues
        .filter(
          (issue) =>
            severity === null ||
            severityOf(issue.issueType, issue.severity) === severity,
        )
        .map((issue) => issue.pageUrl),
    ).size;
  const exampleOf = (type: string) =>
    issues.find((issue) => issue.issueType === type)?.pageUrl ?? null;

  const pageCount = audit.pagesCrawled;
  const indexable = pages.filter((page) => isOk(page) && !page.isNoindex);
  const noindex = pages.filter((page) => isOk(page) && page.isNoindex).length;
  const redirects = pages.filter(
    (page) =>
      page.fetchClass === "ok" &&
      page.statusCode !== null &&
      page.statusCode >= 300 &&
      page.statusCode < 400,
  ).length;
  const errors = pages.filter(
    (page) =>
      page.fetchClass === "ok" &&
      page.statusCode !== null &&
      page.statusCode >= 400,
  ).length;
  const unread = pages.filter((page) => page.fetchClass !== "ok").length;

  // Speed: averages over the tests that worked.
  const worked = lighthouse.filter((row) => !row.failed);
  const scoreAvg = (
    strategy: "mobile" | "desktop",
    key:
      | "performanceScore"
      | "accessibilityScore"
      | "bestPracticesScore"
      | "seoScore"
      | "lcpMs"
      | "inpMs"
      | "cls"
      | "ttfbMs",
  ) =>
    average(
      worked.flatMap((row) => {
        const value = row[key];
        return row.strategy === strategy && value !== null ? [value] : [];
      }),
    );
  const phoneScore = scoreAvg("mobile", "performanceScore");
  const computerScore = scoreAvg("desktop", "performanceScore");
  const testedUrls = [
    ...new Set(worked.flatMap((row) => (row.pageUrl ? [row.pageUrl] : []))),
  ];
  const scoreFor = (url: string, strategy: "mobile" | "desktop") =>
    worked.find((row) => row.pageUrl === url && row.strategy === strategy)
      ?.performanceScore ?? null;

  // Since the last audit, on the pages read both times.
  const changes = overview.changes;
  const fixedCount = changes ? pagesTotal(changes.fixed) : 0;
  const newCount = changes ? pagesTotal(changes.added) : 0;
  const stillCount = changes ? pagesTotal(changes.still) : 0;
  const changeTypes = changes
    ? sort(
        [
          ...new Set([
            ...changes.fixed.map((row) => row.issueType),
            ...changes.added.map((row) => row.issueType),
            ...changes.still.map((row) => row.issueType),
          ]),
        ].map((type) => {
          const pick = (rows: { issueType: string; pages: number }[]) =>
            rows.find((row) => row.issueType === type)?.pages ?? 0;
          const still = pick(changes.still);
          return {
            type,
            severity: severityOf(type, "info"),
            before: still + pick(changes.fixed),
            now: still + pick(changes.added),
          };
        }),
        (a, b) =>
          ISSUE_SEVERITY_ORDER[a.severity] - ISSUE_SEVERITY_ORDER[b.severity] ||
          Math.max(b.before, b.now) - Math.max(a.before, a.now),
      )
    : [];

  type DocPage = { name: string; title: string; body: ReactNode };
  const docPages: DocPage[] = [];

  // Overview
  const statusSegments: [string, number, string][] = [
    ["Indexable", indexable.length, "#257de0"],
    ["Redirect", redirects, "#84b9f3"],
    ["Noindex", noindex, "#fbb315"],
    ["Error", errors, "#dc3c3d"],
    ["Couldn’t be read", unread, "#9a9a9a"],
  ];
  const maxSeverity = Math.max(...SEVERITIES.map((s) => instances[s]), 1);
  docPages.push({
    name: "Overview",
    title: "overview",
    body: (
      <>
        <div>
          <h1>Site audit: {host}</h1>
          <p className="cap" style={{ marginTop: 4, fontSize: 13 }}>
            {businessName} · audit of {auditDay}
            {previousDay ? ` · compared with ${previousDay}` : ""}
          </p>
        </div>
        <div className="kp">
          <Tile
            label="Pages crawled"
            value={pageCount.toLocaleString("en-US")}
            sub={
              audit.pathPrefix
                ? `Subfolder ${audit.pathPrefix}/`
                : unread
                  ? `${unread} couldn’t be read`
                  : "Whole site, none blocked"
            }
          />
          <Tile
            label="Indexable by Google"
            value={
              <>
                {indexable.length}
                <small> of {pages.length}</small>
              </>
            }
            sub={`${pages.length - indexable.length} redirect, error or noindex`}
          />
          <Tile
            label="Issues found"
            value={totalIssues.toLocaleString("en-US")}
            sub={
              <span className="pr">
                {SEVERITIES.map((s) => (
                  <em key={s} title={SEVL[s]}>
                    <i className="dot" style={{ background: SEVC[s] }} />
                    {instances[s].toLocaleString("en-US")}
                  </em>
                ))}
              </span>
            }
          />
          {phoneScore !== null ? (
            <Tile
              label="Speed score, phone"
              value={
                <>
                  {Math.round(phoneScore)}
                  <small> / 100</small>
                </>
              }
              sub={
                <>
                  <i
                    className="dot"
                    style={{ background: TONE[tone(phoneScore)] }}
                  />
                  {WORD[tone(phoneScore)]}
                </>
              }
            />
          ) : (
            <Tile label="Speed score, phone" value={dash} sub="Not tested" />
          )}
          {computerScore !== null ? (
            <Tile
              label="Speed score, computer"
              value={
                <>
                  {Math.round(computerScore)}
                  <small> / 100</small>
                </>
              }
              sub={
                <>
                  <i
                    className="dot"
                    style={{ background: TONE[tone(computerScore)] }}
                  />
                  {WORD[tone(computerScore)]}
                </>
              }
            />
          ) : (
            <Tile label="Speed score, computer" value={dash} sub="Not tested" />
          )}
          {changes && data.previousStartedAt ? (
            <Tile
              label={`Since ${shortDay(data.previousStartedAt)}`}
              value={
                <>
                  <span className="gd">−{fixedCount}</span>{" "}
                  <span className="bad">+{newCount}</span>
                </>
              }
              sub={`${fixedCount} fixed, ${newCount} new, ${stillCount} still open`}
            />
          ) : (
            <Tile label="Since the last audit" value={dash} sub="First audit" />
          )}
        </div>
        <div className="sec">
          <div className="sh">
            <h2>Pages by status</h2>
            <span className="cap">{pages.length} pages</span>
          </div>
          <div className="stk">
            {statusSegments
              .filter(([, count]) => count)
              .map(([label, count, color]) => (
                <i
                  key={label}
                  style={{ flex: `${count} 0 0`, background: color }}
                  title={`${label}: ${count}`}
                />
              ))}
          </div>
          <Legend
            items={statusSegments
              .filter(([, count]) => count)
              .map(([label, count, color]) => [`${label} ${count}`, color])}
          />
        </div>
        <div className="sec">
          <div className="sh">
            <h2>Issues by severity</h2>
            <span className="cap">
              {totalIssues} issues on {pagesWith(null)} of {pages.length} pages
            </span>
          </div>
          <div className="bars" style={{ "--lw": "260px" } as CSSProperties}>
            {SEVERITIES.map((s) => (
              <Bar
                key={s}
                name={
                  <>
                    {SEVL[s]}{" "}
                    <span className="mut">
                      · {bySeverity(s).length} types, {pagesWith(s)} pages
                    </span>
                  </>
                }
                value={instances[s]}
                max={maxSeverity}
                color={SEVC[s]}
              />
            ))}
          </div>
        </div>
        {types.length ? (
          <div className="sec">
            <div className="sh">
              <h2>Fix these first</h2>
              <span className="cap">Most serious, then most pages</span>
            </div>
            <table className="tb" style={{ fontSize: 13 }}>
              <thead>
                <tr>
                  <th scope="col" className="r" style={{ width: "5%" }}>
                    #
                  </th>
                  <th scope="col" style={{ width: "37%" }}>
                    Issue
                  </th>
                  <th scope="col" style={{ width: "15%" }}>
                    Severity
                  </th>
                  <th scope="col" className="r" style={{ width: "9%" }}>
                    Pages
                  </th>
                  <th scope="col" style={{ width: "34%" }}>
                    Example page
                  </th>
                </tr>
              </thead>
              <tbody>
                {types.slice(0, 5).map((row, index) => {
                  const example = exampleOf(row.type);
                  return (
                    <tr key={row.type}>
                      <td className="r" style={{ fontWeight: 600 }}>
                        {index + 1}
                      </td>
                      <th scope="row">{titleOf(row.type)}</th>
                      <td>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          <i
                            className="dot"
                            style={{ background: SEVC[row.severity] }}
                          />
                          {SEVL[row.severity]}
                        </span>
                      </td>
                      <td className="r">{row.pages}</td>
                      <td className="mut">
                        {example ? pathOf(example) : "–"}
                        {row.pages > 1 ? ` +${row.pages - 1}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </>
    ),
  });

  // Issues
  const maxType = Math.max(...types.map((row) => row.pages), 1);
  const health = overview.health;
  const healthRows: [string, number, string][] = health
    ? [
        ["Search engines can’t use", health.unusable, "#dc3c3d"],
        ["Not in the sitemap", health["not-in-sitemap"], "#fbb315"],
        ["No meta description", health["no-description"], "#fbb315"],
        ["No structured data", health["no-structured-data"], "#257de0"],
        ["No social preview image", health["no-share-image"], "#257de0"],
        ["Redirects", health.redirects, "#257de0"],
        ["Couldn’t be read", health.unread, "#257de0"],
      ]
    : [];
  docPages.push({
    name: "Issues",
    title: "issues",
    body: (
      <>
        <div className="sh">
          <h1>Issues by type</h1>
          <SeverityLegend />
        </div>
        <div className="sec">
          <p className="cap">
            Pages affected by each issue type, {pageCount} pages crawled
          </p>
          <div className="bars" style={{ "--lw": "250px" } as CSSProperties}>
            {SEVERITIES.map((s) => {
              const group = bySeverity(s);
              if (!group.length) return null;
              return [
                <span key={`${s}-head`} className="gh">
                  {SEVL[s]} · {group.length} types
                </span>,
                ...group.map((row) => (
                  <Bar
                    key={row.type}
                    name={titleOf(row.type)}
                    value={row.pages}
                    max={maxType}
                    color={SEVC[s]}
                  />
                )),
              ];
            })}
          </div>
        </div>
        {healthRows.length ? (
          <div className="sec">
            <div className="sh">
              <h2>Can search engines use your pages?</h2>
              <span className="cap">Pages, out of {pages.length}</span>
            </div>
            <div className="bars" style={{ "--lw": "250px" } as CSSProperties}>
              {healthRows.map(([label, count, color]) => (
                <Bar
                  key={label}
                  name={label}
                  value={count}
                  max={Math.max(pages.length, 1)}
                  color={color}
                />
              ))}
            </div>
          </div>
        ) : null}
      </>
    ),
  });

  // Speed
  if (worked.length) {
    const scoreRows: [
      string,
      (
        | "performanceScore"
        | "accessibilityScore"
        | "bestPracticesScore"
        | "seoScore"
      ),
    ][] = [
      ["Performance", "performanceScore"],
      ["Accessibility", "accessibilityScore"],
      ["Best practices", "bestPracticesScore"],
      ["SEO", "seoScore"],
    ];
    const vitals: [
      string,
      "lcpMs" | "inpMs" | "cls" | "ttfbMs",
      number,
      number,
      number,
      (value: number) => string,
    ][] = [
      [
        "Main content appears (LCP)",
        "lcpMs",
        2500,
        4000,
        8000,
        (v) => `${(v / 1000).toFixed(1)}s`,
      ],
      [
        "Delay after a tap (INP)",
        "inpMs",
        200,
        500,
        600,
        (v) => `${Math.round(v)}ms`,
      ],
      ["Page jumping around (CLS)", "cls", 0.1, 0.25, 0.3, (v) => v.toFixed(2)],
      [
        "Server wait (TTFB)",
        "ttfbMs",
        800,
        1800,
        2000,
        (v) => `${Math.round(v)}ms`,
      ],
    ];
    docPages.push({
      name: "Speed",
      title: "speed",
      body: (
        <>
          <div className="sh">
            <h1>Speed and quality</h1>
            <Legend
              items={[
                ["Phone", PHONE],
                ["Computer", COMPUTER],
              ]}
            />
          </div>
          <p className="cap" style={{ marginTop: -12 }}>
            Google Lighthouse, {testedUrls.length} pages tested (
            {audit.lighthouseCompleted} tests, {audit.lighthouseFailed} failed).
            Averages across tested pages.
          </p>
          <div className="sec">
            <div className="sh">
              <h2>Lighthouse scores</h2>
              <span className="cap">
                Out of 100 · dashed lines at 50 and 90 (poor / needs work /
                good)
              </span>
            </div>
            <div
              className="bars"
              style={{
                gridTemplateColumns: "130px minmax(0,1fr) 120px",
                rowGap: 4,
              }}
            >
              {scoreRows.map(([label, key]) => {
                const phone = scoreAvg("mobile", key);
                const computer = scoreAvg("desktop", key);
                return [
                  <span
                    key={`${key}-n`}
                    className="n"
                    style={{
                      gridRow: "span 2",
                      alignSelf: "center",
                      fontWeight: 500,
                    }}
                  >
                    {label}
                  </span>,
                  phone !== null ? (
                    <span key={`${key}-p`} style={{ display: "contents" }}>
                      {scoreBar(phone, PHONE)}
                      <span className="v">
                        {Math.round(phone)}{" "}
                        <span className="mut" style={{ fontWeight: 400 }}>
                          {WORD[tone(phone)]}
                        </span>
                      </span>
                    </span>
                  ) : (
                    <span
                      key={`${key}-p`}
                      style={{ gridColumn: "2 / 4" }}
                      className="mut"
                    >
                      Phone not tested
                    </span>
                  ),
                  computer !== null ? (
                    <span key={`${key}-c`} style={{ display: "contents" }}>
                      {scoreBar(computer, COMPUTER)}
                      <span className="v">
                        {Math.round(computer)}{" "}
                        <span className="mut" style={{ fontWeight: 400 }}>
                          {WORD[tone(computer)]}
                        </span>
                      </span>
                    </span>
                  ) : (
                    <span
                      key={`${key}-c`}
                      style={{ gridColumn: "2 / 4" }}
                      className="mut"
                    >
                      Computer not tested
                    </span>
                  ),
                ];
              })}
            </div>
          </div>
          <div className="sec">
            <div className="sh">
              <h2>Page experience</h2>
              <Legend
                items={[
                  ["Good", "#dff3e2"],
                  ["Needs work", "#fdf0d2"],
                  ["Poor", "#fbe0e0"],
                ]}
              />
            </div>
            <div
              className="bars"
              style={{
                gridTemplateColumns: "190px minmax(0,1fr) 70px",
                rowGap: 8,
              }}
            >
              {vitals.map(([label, key, good, poor, max, format]) => {
                const phone = scoreAvg("mobile", key);
                const computer = scoreAvg("desktop", key);
                const at = (value: number) =>
                  `calc(${(Math.min(value / max, 1) * 100).toFixed(1)}% - 6px)`;
                return [
                  <span
                    key={`${key}-n`}
                    className="n"
                    style={{ fontWeight: 500, whiteSpace: "normal" }}
                  >
                    {label}
                    <span
                      className="cap"
                      style={{ display: "block", fontWeight: 400 }}
                    >
                      good ≤ {format(good)}, poor &gt; {format(poor)}
                    </span>
                  </span>,
                  <span
                    key={`${key}-b`}
                    style={{
                      position: "relative",
                      height: 30,
                      display: "block",
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 9,
                        height: 12,
                        display: "flex",
                        gap: 2,
                      }}
                    >
                      <i
                        style={{
                          display: "block",
                          width: `${(good / max) * 100}%`,
                          background: "#dff3e2",
                          borderRadius: "3px 0 0 3px",
                        }}
                      />
                      <i
                        style={{
                          display: "block",
                          width: `${((poor - good) / max) * 100}%`,
                          background: "#fdf0d2",
                        }}
                      />
                      <i
                        style={{
                          display: "block",
                          flex: 1,
                          background: "#fbe0e0",
                          borderRadius: "0 3px 3px 0",
                        }}
                      />
                    </span>
                    {phone !== null ? (
                      <i
                        title={`Phone: ${format(phone)}`}
                        style={{
                          position: "absolute",
                          top: 3,
                          left: at(phone),
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: PHONE,
                          border: "2px solid #fff",
                        }}
                      />
                    ) : null}
                    {computer !== null ? (
                      <i
                        title={`Computer: ${format(computer)}`}
                        style={{
                          position: "absolute",
                          top: 15,
                          left: at(computer),
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: COMPUTER,
                          border: "2px solid #fff",
                        }}
                      />
                    ) : null}
                  </span>,
                  <span
                    key={`${key}-v`}
                    className="v"
                    style={{ lineHeight: 1.35 }}
                  >
                    <span style={{ color: PHONE }}>●</span>{" "}
                    {phone !== null ? format(phone) : "–"}
                    <br />
                    <span style={{ color: COMPUTER }}>●</span>{" "}
                    {computer !== null ? format(computer) : "–"}
                  </span>,
                ];
              })}
            </div>
          </div>
          <div className="sec">
            <div className="sh">
              <h2>Performance by page</h2>
              <span className="cap">Phone → computer, 0 to 100</span>
            </div>
            <div
              className="bars"
              style={{ gridTemplateColumns: "250px minmax(0,1fr) 64px" }}
            >
              {testedUrls.slice(0, 10).map((url) => {
                const phone = scoreFor(url, "mobile");
                const computer = scoreFor(url, "desktop");
                const lo = Math.min(
                  phone ?? computer ?? 0,
                  computer ?? phone ?? 0,
                );
                const hi = Math.max(phone ?? 0, computer ?? 0);
                return [
                  <span key={`${url}-n`} className="n">
                    {pathOf(url)}
                  </span>,
                  <span
                    key={`${url}-b`}
                    style={{
                      position: "relative",
                      height: 16,
                      display: "block",
                    }}
                  >
                    <b
                      style={{
                        position: "absolute",
                        top: 7,
                        height: 2,
                        left: `${lo}%`,
                        width: `${hi - lo}%`,
                        background: "#c2c2c2",
                      }}
                    />
                    {phone !== null ? (
                      <i
                        style={{
                          position: "absolute",
                          top: 2,
                          left: `calc(${phone}% - 6px)`,
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: PHONE,
                        }}
                      />
                    ) : null}
                    {computer !== null ? (
                      <i
                        style={{
                          position: "absolute",
                          top: 2,
                          left: `calc(${computer}% - 6px)`,
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          background: COMPUTER,
                        }}
                      />
                    ) : null}
                  </span>,
                  <span key={`${url}-v`} className="v">
                    {phone ?? "–"} → {computer ?? "–"}
                  </span>,
                ];
              })}
            </div>
          </div>
          {speed && speed.causes.length ? (
            <div className="sec">
              <div className="sh">
                <h2>What slows pages down</h2>
                <span className="cap">Phone tests, pages affected</span>
              </div>
              <div
                className="bars"
                style={{ gridTemplateColumns: "300px minmax(0,1fr) 44px" }}
              >
                {speed.causes.slice(0, 8).map((cause) => (
                  <Bar
                    key={cause.key}
                    name={cause.title}
                    value={cause.pages}
                    max={Math.max(speed.testedPages, 1)}
                    color="#257de0"
                    label={`${cause.pages} of ${speed.testedPages}`}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </>
      ),
    });
  }

  // Since the last audit
  if (changes && data.previousStartedAt) {
    const previous = data.previousStartedAt;
    const totalBefore = changeTypes.reduce((t, row) => t + row.before, 0);
    const totalNow = changeTypes.reduce((t, row) => t + row.now, 0);
    const severityTotals = SEVERITIES.map((s) => ({
      severity: s,
      before: changeTypes
        .filter((row) => row.severity === s)
        .reduce((t, row) => t + row.before, 0),
      now: changeTypes
        .filter((row) => row.severity === s)
        .reduce((t, row) => t + row.now, 0),
    }));
    const maxSev = Math.max(
      ...severityTotals.flatMap((row) => [row.before, row.now]),
      1,
    );
    const maxRow = Math.max(
      ...changeTypes.flatMap((row) => [row.before, row.now]),
      1,
    );
    docPages.push({
      name: "Since last audit",
      title: "since last audit",
      body: (
        <>
          <div>
            <h1>Since the last audit</h1>
            <p className="cap" style={{ marginTop: 4, fontSize: 13 }}>
              {longDay(previous)} → {auditDay} · pages read both times
            </p>
          </div>
          <div className="kp k4">
            <Tile label="Issues then" value={totalBefore} />
            <Tile label="Issues now" value={totalNow} />
            <Tile
              label="Fixed"
              value={<span className="gd">{fixedCount}</span>}
              sub={`${changes.fixed.length} issue types`}
            />
            <Tile
              label="New"
              value={<span className="bad">{newCount}</span>}
              sub={`${changes.added.length} issue types`}
            />
          </div>
          <div className="sec">
            <h2>Issues by severity, then and now</h2>
            <div
              className="bars"
              style={{
                gridTemplateColumns: "90px minmax(0,1fr) 84px",
                rowGap: 4,
              }}
            >
              {severityTotals.map((row) => [
                <span
                  key={`${row.severity}-n`}
                  className="n"
                  style={{
                    gridRow: "span 2",
                    alignSelf: "center",
                    fontWeight: 500,
                  }}
                >
                  {SEVL[row.severity]}
                </span>,
                <span
                  key={`${row.severity}-b`}
                  className="trk"
                  style={{ height: 12 }}
                >
                  <i
                    style={{
                      width: `${((row.before / maxSev) * 100).toFixed(1)}%`,
                      background: "#c2c2c2",
                    }}
                  />
                </span>,
                <span
                  key={`${row.severity}-bv`}
                  className="v mut"
                  style={{ fontWeight: 400 }}
                >
                  {shortDay(previous)} · {row.before}
                </span>,
                <span
                  key={`${row.severity}-a`}
                  className="trk"
                  style={{ height: 12 }}
                >
                  <i
                    style={{
                      width: `${((row.now / maxSev) * 100).toFixed(1)}%`,
                      background: SEVC[row.severity],
                    }}
                  />
                </span>,
                <span key={`${row.severity}-av`} className="v">
                  {shortDay(audit.startedAt)} · {row.now}
                </span>,
              ])}
            </div>
          </div>
          <div className="sec">
            <div className="sh">
              <h2>Pages affected, by issue type</h2>
              <div className="lg">
                <span>
                  <i
                    className="dot"
                    style={{ background: "#fff", border: "2px solid #8a8a8a" }}
                  />
                  {shortDay(previous)}
                </span>
                <span>
                  <i className="dot" style={{ background: "#191919" }} />
                  {shortDay(audit.startedAt)}
                </span>
              </div>
            </div>
            <div
              className="bars"
              style={{
                gridTemplateColumns: "250px minmax(0,1fr) 120px",
                rowGap: 3,
              }}
            >
              {changeTypes.map((row) => {
                const lo = Math.min(row.before, row.now);
                const hi = Math.max(row.before, row.now);
                const change = row.now - row.before;
                return [
                  <span key={`${row.type}-n`} className="n">
                    <i
                      className="dot"
                      style={{ background: SEVC[row.severity], marginRight: 6 }}
                    />
                    {titleOf(row.type)}
                  </span>,
                  <span
                    key={`${row.type}-b`}
                    style={{
                      position: "relative",
                      height: 14,
                      display: "block",
                    }}
                  >
                    <b
                      style={{
                        position: "absolute",
                        top: 6,
                        height: 2,
                        left: `${((lo / maxRow) * 100).toFixed(1)}%`,
                        width: `${(((hi - lo) / maxRow) * 100).toFixed(1)}%`,
                        background: "#c2c2c2",
                      }}
                    />
                    <i
                      style={{
                        position: "absolute",
                        top: 2,
                        left: `calc(${((row.before / maxRow) * 100).toFixed(1)}% - 5px)`,
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: "#fff",
                        border: "2px solid #8a8a8a",
                      }}
                    />
                    <i
                      style={{
                        position: "absolute",
                        top: 2,
                        left: `calc(${((row.now / maxRow) * 100).toFixed(1)}% - 5px)`,
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: "#191919",
                      }}
                    />
                  </span>,
                  <span
                    key={`${row.type}-v`}
                    className={`v ${change > 0 ? "bad" : change < 0 ? "gd" : ""}`}
                    style={{ fontWeight: change ? 500 : 400 }}
                  >
                    {row.before} → {row.now}
                    {change === 0 ? (
                      <span className="mut"> no change</span>
                    ) : null}
                  </span>,
                ];
              })}
            </div>
          </div>
        </>
      ),
    });
  }

  // Every page: search and speed
  const scoreCell = (url: string, strategy: "mobile" | "desktop") => {
    const value = scoreFor(url, strategy);
    return value === null ? (
      dash
    ) : (
      <span className={value < 50 ? "bad" : value < 90 ? "wrn" : undefined}>
        {value}
      </span>
    );
  };
  const issueCounts = new Map<string, number>();
  for (const issue of issues)
    issueCounts.set(issue.pageUrl, (issueCounts.get(issue.pageUrl) ?? 0) + 1);
  const truncated = pages.length < pageCount;
  docPages.push({
    name: "Every page: search and speed",
    title: "every page, search and speed",
    body: (
      <>
        <div className="sh">
          <h1>Every page: search and speed</h1>
          <span className="cap">Amber and red: outside recommended range</span>
        </div>
        <Table
          heads={[
            ["Page", "25%"],
            ["Status", "12%"],
            ["Indexable", "8%"],
            ["~Issues", "6%"],
            ["~Answer ms", "7%"],
            ["~Phone", "6%"],
            ["~Comp.", "6%"],
            ["~Title chars", "6%"],
            ["~Desc. chars", "6%"],
            ["Canonical", "7%"],
            ["Sitemap", "6%"],
            ["~Clicks deep", "5%"],
          ]}
          rows={pages.map((page) => {
            const ok = isOk(page);
            const status =
              page.fetchClass !== "ok" ? (
                <span className="mut">Not read</span>
              ) : page.statusCode !== null && page.statusCode >= 400 ? (
                <span className="bad">{page.statusCode}</span>
              ) : page.redirectUrl ? (
                `${page.statusCode} → ${pathOf(page.redirectUrl)}`
              ) : (
                String(page.statusCode ?? "–")
              );
            return [
              pathOf(page.url),
              status,
              ok && !page.isNoindex ? (
                "Yes"
              ) : ok ? (
                <span key="i" className="wrn">
                  noindex
                </span>
              ) : (
                <span key="i" className="mut">
                  No
                </span>
              ),
              issueCounts.get(page.url) ?? dash,
              page.responseTimeMs !== null ? (
                <span
                  key="t"
                  className={page.responseTimeMs > 1500 ? "bad" : undefined}
                >
                  {page.responseTimeMs.toLocaleString("en-US")}
                </span>
              ) : (
                dash
              ),
              scoreCell(page.url, "mobile"),
              scoreCell(page.url, "desktop"),
              ok ? lengthCell(page.title, 10, 60) : dash,
              ok ? lengthCell(page.metaDescription, 70, 160) : dash,
              ok
                ? page.canonicalUrl
                  ? page.canonicalUrl === page.url
                    ? "Self"
                    : pathOf(page.canonicalUrl)
                  : dash
                : dash,
              ok ? yesNo(page.inSitemap) : dash,
              page.crawlDepth === null ? (
                <span key="d" className="wrn">
                  none
                </span>
              ) : (
                page.crawlDepth
              ),
            ];
          })}
        />
        <p className="cap">
          {truncated
            ? `The first ${pages.length} of ${pageCount} pages, by address. `
            : ""}
          Phone, Comp.: Lighthouse performance (0–100), tested pages only. Title
          10–60 and description 70–160 characters recommended. Clicks deep:
          clicks from the home page; none = only in the sitemap.
        </p>
      </>
    ),
  });

  // Every page: content and sharing
  docPages.push({
    name: "Every page: content and sharing",
    title: "every page, content and sharing",
    body: (
      <>
        <div className="sh">
          <h1>Every page: content and sharing</h1>
          <span className="cap">Redirects and errors have no content</span>
        </div>
        <Table
          heads={[
            ["Page", "22%"],
            ["~Words", "6%"],
            ["~H1", "4%"],
            ["~H2", "4%"],
            ["~H3", "4%"],
            ["~H4", "4%"],
            ["~H5", "4%"],
            ["~H6", "4%"],
            ["~Images", "6%"],
            ["~No alt", "5%"],
            ["~Int. links", "6%"],
            ["~Ext. links", "6%"],
            ["Schema", "7%"],
            ["OG title", "6%"],
            ["OG text", "6%"],
            ["OG image", "6%"],
          ]}
          rows={pages.map((page) => {
            if (!isOk(page) || !page.isAnalyzed)
              return [
                pathOf(page.url),
                ...Array.from({ length: 15 }, () => dash),
              ];
            return [
              pathOf(page.url),
              <span
                key="w"
                className={orZero(page.wordCount) < 150 ? "wrn" : undefined}
              >
                {orZero(page.wordCount).toLocaleString("en-US")}
              </span>,
              <span key="h1" className={page.h1Count === 1 ? undefined : "wrn"}>
                {orZero(page.h1Count)}
              </span>,
              orZero(page.h2Count),
              orZero(page.h3Count),
              orZero(page.h4Count),
              orZero(page.h5Count),
              orZero(page.h6Count),
              orZero(page.imagesTotal),
              <span
                key="alt"
                className={orZero(page.imagesMissingAlt) ? "wrn" : undefined}
              >
                {orZero(page.imagesMissingAlt)}
              </span>,
              orZero(page.internalLinkCount),
              orZero(page.externalLinkCount),
              yesNo(page.hasStructuredData),
              yesNo(Boolean(page.ogTitle)),
              yesNo(Boolean(page.ogDescription)),
              yesNo(Boolean(page.ogImage)),
            ];
          })}
        />
        <p className="cap">
          No alt: images without alt text. Int. / Ext. links: links to this site
          / other sites. Schema: structured data. OG: what shows when the page
          is shared on social media.
        </p>
      </>
    ),
  });

  // Issue log
  const logRows = (severities: IssueSeverity[]) =>
    issues
      .filter((issue) =>
        severities.includes(severityOf(issue.issueType, issue.severity)),
      )
      .map((issue) => {
        const severity = severityOf(issue.issueType, issue.severity);
        return [
          pathOf(issue.pageUrl),
          <span
            key="i"
            style={{ display: "inline-flex", alignItems: "baseline", gap: 5 }}
          >
            <i className="dot" style={{ background: SEVC[severity] }} />
            {titleOf(issue.issueType)}
          </span>,
          detailText(issue.detailsJson) || dash,
        ];
      });
  const logHeads: [string, string][] = [
    ["Page", "26%"],
    ["Issue", "28%"],
    ["Detail", "46%"],
  ];
  const seriousRows = logRows(["critical", "warning"]);
  const minorRows = logRows(["info"]);
  const logTruncated = issues.length < totalIssues;
  const about: [string, string][] = [
    ["Started", dateTime(audit.startedAt)],
    ["Finished", audit.completedAt ? dateTime(audit.completedAt) : "–"],
    ["Start page", audit.startUrl],
    [
      "Crawl scope",
      audit.pathPrefix ? `Subfolder ${audit.pathPrefix}/` : "Domain",
    ],
    ["Page limit", audit.maxPages !== null ? String(audit.maxPages) : "–"],
    ["Read", String(pageCount)],
    ["Couldn’t be read", String(unread)],
    ["Render JavaScript", audit.renderJavaScript ? "On" : "Off"],
    [
      "Skipped paths",
      audit.excludePaths.length ? audit.excludePaths.join(", ") : "None",
    ],
    [
      "Speed tests",
      `${audit.lighthouseCompleted} worked, ${audit.lighthouseFailed} failed`,
    ],
  ];
  docPages.push({
    name: "Issue log",
    title: "issue log, serious and warnings",
    body: (
      <>
        <div className="sh">
          <h1>Issue log: serious and warnings</h1>
          <SeverityLegend />
        </div>
        {seriousRows.length ? (
          <Table heads={logHeads} rows={seriousRows} />
        ) : (
          <p className="cap">No serious issues or warnings.</p>
        )}
      </>
    ),
  });
  docPages.push({
    name: "Issue log",
    title: "issue log, minor, and audit settings",
    body: (
      <>
        <div className="sh">
          <h1>Issue log: minor</h1>
          <SeverityLegend />
        </div>
        {minorRows.length ? (
          <Table heads={logHeads} rows={minorRows} />
        ) : (
          <p className="cap">No minor issues.</p>
        )}
        {logTruncated ? (
          <p className="cap">
            The first {issues.length} of {totalIssues} issues. Every issue is in
            the Site audit and its export.
          </p>
        ) : null}
        <div className="sec" style={{ marginTop: 12 }}>
          <h2>About this audit</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(5, 1fr)",
              gap: "10px 14px",
              fontSize: 12.5,
            }}
          >
            {about.map(([label, value]) => (
              <span key={label} style={{ overflowWrap: "anywhere" }}>
                <span className="cap" style={{ display: "block" }}>
                  {label}
                </span>
                {value}
              </span>
            ))}
          </div>
        </div>
      </>
    ),
  });

  return (
    <>
      {docPages.map((page, index) => (
        <Sheet key={page.title}>
          <div className="hd">
            <SheetBrand />
            <span>
              Site audit · {host}
              <br />
              {auditDay} · {page.name}
            </span>
          </div>
          {page.body}
          <div className="ft">
            <span>
              Prepared for {businessName} · {SECONDARY_DOMAIN}
            </span>
            <span>
              Page {index + 1} of {docPages.length}
            </span>
          </div>
        </Sheet>
      ))}
    </>
  );
}
