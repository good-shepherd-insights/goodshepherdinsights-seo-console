/* eslint-disable max-lines -- every audit report block source stays in one file */
import { sortBy } from "remeda";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { listAuditLighthouseResults } from "@/server/features/audit/repositories/auditResultsQueries";
import { AuditReportService } from "@/server/features/audit/services/AuditReportService";
import type { ChartResult } from "@/server/features/reports/blocks/chartData";
import {
  average,
  day,
  daysBetween,
  fullDay,
  hostOf,
  num,
  pathOf,
} from "@/server/features/reports/blocks/format";
import {
  SEVERITY_COLORS,
  STATUS_COLORS,
  Stacked,
  Table,
  Tiles,
  type Part,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import {
  getIssueDescriptor,
  ISSUE_SEVERITY_ORDER,
  type IssueSeverity,
} from "@/shared/audit-issues";
import { AuditStatus } from "@/shared/audit-status";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Site audit blocks: the newest finished audit of the project's site, read
 * from the stored audit (pages, issues, speed tests). Nothing here crawls.
 */

const NO_AUDIT =
  "No site audit yet. Run one and Waypoint checks every page of the site.";
const STALE_DAYS = 45;
const SEVERITY_WORD: Record<IssueSeverity, string> = {
  critical: "Fix first",
  warning: "Worth fixing",
  info: "Good to know",
};

async function readAudit(ctx: ReportContext) {
  return ctx.once("audit", async () => {
    const own = ctx.project.domain ? hostOf(ctx.project.domain) : null;
    const audits = (
      await AuditRepository.getAuditsByProject(ctx.project.id)
    ).filter((audit) => audit.status === AuditStatus.Completed);
    const audit =
      audits.find((candidate) => own && hostOf(candidate.startUrl) === own) ??
      audits[0];
    if (!audit) return null;
    const [overview, pages, lighthouse] = await Promise.all([
      AuditReportService.getOverview(audit.id, ctx.project.id),
      AuditRepository.getPagesForAudit(audit.id),
      listAuditLighthouseResults(audit.id),
    ]);
    const issues = sortBy(
      overview.issueTypes.flatMap((row) => {
        const descriptor = getIssueDescriptor(row.issueType);
        return descriptor
          ? [
              {
                type: row.issueType,
                severity: row.severity as IssueSeverity,
                pages: row.pages,
                title: descriptor.title,
                fix: descriptor.howToFix,
              },
            ]
          : [];
      }),
      [(row) => ISSUE_SEVERITY_ORDER[row.severity], "asc"],
      [(row) => row.pages, "desc"],
    );
    const status = {
      ok: pages.filter(
        (p) =>
          p.fetchClass === "ok" &&
          (p.statusCode ?? 0) >= 200 &&
          (p.statusCode ?? 0) < 300,
      ).length,
      redirects: pages.filter(
        (p) =>
          p.fetchClass === "ok" &&
          (p.statusCode ?? 0) >= 300 &&
          (p.statusCode ?? 0) < 400,
      ).length,
      broken: pages.filter(
        (p) => p.fetchClass === "ok" && (p.statusCode ?? 0) >= 400,
      ).length,
      unread: pages.filter((p) => p.fetchClass !== "ok").length,
    };
    const tested = lighthouse.filter((row) => !row.errorMessage);
    return { audit, overview, pages, issues, status, tested };
  });
}

type AuditData = NonNullable<Awaited<ReturnType<typeof readAudit>>>;

function base(data: AuditData, ctx: ReportContext): Resolved {
  const at = data.audit.completedAt ?? data.audit.startedAt;
  const count = (severity: IssueSeverity) =>
    data.issues
      .filter((issue) => issue.severity === severity)
      .reduce((sum, issue) => sum + issue.pages, 0);
  const mobile = data.tested.filter(
    (row) => row.strategy === "mobile" && row.performanceScore !== null,
  );
  const speed = average(mobile.map((row) => row.performanceScore ?? 0));
  return {
    state: daysBetween(at, ctx.now) > STALE_DAYS ? "stale" : "ready",
    date: at,
    facts: [
      `Site audit of ${hostOf(data.audit.startUrl)}, ${fullDay(at)}: ${num(data.audit.pagesCrawled)} pages read.`,
      `Pages working: ${data.status.ok}. Redirects: ${data.status.redirects}. Broken: ${data.status.broken}. Couldn't be read: ${data.status.unread}.`,
      `Issues on pages, fix first: ${count("critical")}; worth fixing: ${count("warning")}; good to know: ${count("info")}.`,
      ...data.issues
        .slice(0, 10)
        .map(
          (issue) =>
            `${SEVERITY_WORD[issue.severity]}: ${issue.title} on ${issue.pages} pages.`,
        ),
      speed !== null
        ? `Average mobile speed score of ${mobile.length} tested pages: ${num(speed)} of 100.`
        : "",
    ].filter(Boolean),
    headline: [
      {
        value: num(data.status.broken),
        label: data.status.broken === 1 ? "broken page" : "broken pages",
      },
    ],
    method: {
      label: "Site audit",
      detail: `Waypoint site audit · ${num(data.audit.pagesCrawled)} pages · ${fullDay(at)}`,
    },
  };
}

async function withAudit(
  ctx: ReportContext,
  draw: (data: AuditData, resolved: Resolved) => Resolved | Promise<Resolved>,
): Promise<Resolved> {
  const data = await readAudit(ctx);
  if (!data) return empty(NO_AUDIT);
  return draw(data, base(data, ctx));
}

export function auditKpis(block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    const critical = data.issues.filter((i) => i.severity === "critical");
    const mobile = data.tested.filter(
      (row) => row.strategy === "mobile" && row.performanceScore !== null,
    );
    const speed = average(mobile.map((row) => row.performanceScore ?? 0));
    const all: Record<string, Tile> = {
      pages: { label: "Pages checked", value: num(data.audit.pagesCrawled) },
      broken: {
        label: "Broken pages",
        value: num(data.status.broken),
        status: data.status.broken ? "fix" : "good",
      },
      critical: {
        label: "Fix-first issues",
        value: num(critical.length),
        unit: critical.length === 1 ? "kind" : "kinds",
        status: critical.length ? "fix" : "good",
      },
      speed: {
        label: "Mobile speed",
        value: speed === null ? null : num(speed),
        unit: "of 100",
        missing: "No speed tests",
        status:
          speed === null
            ? undefined
            : speed >= 90
              ? "good"
              : speed >= 50
                ? "room"
                : "fix",
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["pages", "broken", "critical", "speed"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return { ...resolved, bare: !block.title, body: <Tiles tiles={tiles} /> };
  });
}

function statusParts(data: AuditData): Part[] {
  return [
    { label: "Working", value: data.status.ok, color: STATUS_COLORS.good },
    {
      label: "Redirects",
      value: data.status.redirects,
      color: STATUS_COLORS.room,
    },
    { label: "Broken", value: data.status.broken, color: STATUS_COLORS.fix },
    { label: "Couldn't read", value: data.status.unread, color: "#9a9a9a" },
  ].filter((part) => part.value > 0);
}

function severityParts(data: AuditData): Part[] {
  return (["critical", "warning", "info"] as const).map((severity) => ({
    label: SEVERITY_WORD[severity],
    value: data.issues.filter((i) => i.severity === severity).length,
    color: SEVERITY_COLORS[severity],
  }));
}

export function auditStatus(_block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    return {
      ...resolved,
      title: "Pages by status",
      caption: `${num(data.pages.length)} pages`,
      body: (
        <Stacked
          rows={[{ label: day(resolved.date), parts: statusParts(data) }]}
        />
      ),
    };
  });
}

export function auditIssues(block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    if (data.issues.length === 0)
      return {
        ...resolved,
        body: <p className="para">The audit found no issues.</p>,
      };
    const limit = block.options?.limit ?? 10;
    const cut = data.issues.length > limit;
    const table = (rows: AuditData["issues"]) => (
      <Table
        rows={rows}
        columns={[
          {
            header: "Issue",
            cell: (row) => (
              <span
                style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                <i
                  className="dot"
                  style={{ background: SEVERITY_COLORS[row.severity] }}
                />
                {row.title}
              </span>
            ),
          },
          { header: "How urgent", cell: (row) => SEVERITY_WORD[row.severity] },
          {
            header: "Pages",
            right: true,
            cell: (row) => <b>{num(row.pages)}</b>,
          },
        ]}
      />
    );
    return {
      ...resolved,
      title: "What the audit found",
      caption: "Most urgent first",
      splits: true,
      state: cut ? "partial" : resolved.state,
      partial: cut
        ? `Showing ${limit} of ${data.issues.length}, most urgent first.`
        : undefined,
      appendix:
        cut && block.options?.appendix !== false
          ? {
              title: "Every audit issue",
              caption: `${data.issues.length} kinds`,
              body: table(data.issues),
            }
          : undefined,
      body: table(cut ? data.issues.slice(0, limit) : data.issues),
    };
  });
}

function scores(data: AuditData) {
  const byPage = new Map<
    string,
    {
      mobile: number | null;
      desktop: number | null;
      lcp: number | null;
      cls: number | null;
      inp: number | null;
    }
  >();
  for (const row of data.tested) {
    if (!row.pageUrl) continue;
    const entry = byPage.get(row.pageUrl) ?? {
      mobile: null,
      desktop: null,
      lcp: null,
      cls: null,
      inp: null,
    };
    if (row.strategy === "mobile") {
      entry.mobile = row.performanceScore;
      entry.lcp = row.lcpMs;
      entry.cls = row.cls;
      entry.inp = row.inpMs;
    } else entry.desktop = row.performanceScore;
    byPage.set(row.pageUrl, entry);
  }
  return [...byPage.entries()].map(([url, entry]) => ({ url, ...entry }));
}

const scoreTone = (score: number | null) =>
  score === null
    ? "#9a9a9a"
    : score >= 90
      ? STATUS_COLORS.good
      : score >= 50
        ? STATUS_COLORS.room
        : STATUS_COLORS.fix;

export function auditSpeed(block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    const rows = sortBy(scores(data), [
      (row) => row.mobile ?? 101,
      "asc",
    ]).slice(0, block.options?.limit ?? 10);
    if (rows.length === 0) return empty("The audit has no speed tests.");
    const cell = (score: number | null) => (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <i className="dot" style={{ background: scoreTone(score) }} />
        {score === null ? "–" : num(score)}
      </span>
    );
    return {
      ...resolved,
      title: "Speed scores",
      caption: "Out of 100 · slowest first",
      body: (
        <>
          <Table
            rows={rows}
            columns={[
              { header: "Page", cell: (row) => pathOf(row.url) },
              {
                header: "Mobile",
                right: true,
                cell: (row) => cell(row.mobile),
              },
              {
                header: "Computer",
                right: true,
                cell: (row) => cell(row.desktop),
              },
            ]}
          />
          <p className="cap">
            90 and up is good, 50 to 89 needs work, under 50 is slow.
          </p>
        </>
      ),
    };
  });
}

const vitalCell = (text: string, color: string) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
    <i className="dot" style={{ background: color }} />
    {text}
  </span>
);

export function auditVitals(block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    const rows = scores(data)
      .filter((row) => row.lcp !== null || row.cls !== null || row.inp !== null)
      .slice(0, block.options?.limit ?? 10);
    if (rows.length === 0) return empty("The audit has no mobile speed tests.");
    const tone = (value: number | null, good: number, poor: number) =>
      value === null
        ? "#9a9a9a"
        : value <= good
          ? STATUS_COLORS.good
          : value <= poor
            ? STATUS_COLORS.room
            : STATUS_COLORS.fix;
    return {
      ...resolved,
      title: "Page experience on mobile",
      caption: "Google's Core Web Vitals, lab test",
      body: (
        <Table
          rows={rows}
          columns={[
            { header: "Page", cell: (row) => pathOf(row.url) },
            {
              header: "Main content shows",
              right: true,
              cell: (row) =>
                vitalCell(
                  row.lcp === null ? "–" : `${num(row.lcp / 1000, 1)}s`,
                  tone(row.lcp, 2500, 4000),
                ),
            },
            {
              header: "Layout shift",
              right: true,
              cell: (row) =>
                vitalCell(
                  row.cls === null ? "–" : num(row.cls, 2),
                  tone(row.cls, 0.1, 0.25),
                ),
            },
          ]}
        />
      ),
    };
  });
}

const pagesTotal = (rows: { pages: number }[]) =>
  rows.reduce((total, row) => total + row.pages, 0);

export function auditChanges(_block: ReportBlock, ctx: ReportContext) {
  return withAudit(ctx, (data, resolved) => {
    const changes = data.overview.changes;
    if (!changes) return empty("Changes need two audits of the site.");
    const title = (type: string) => getIssueDescriptor(type)?.title ?? type;
    const fixed = pagesTotal(changes.fixed);
    const added = pagesTotal(changes.added);
    const still = pagesTotal(changes.still);
    return {
      ...resolved,
      title: "Since the last audit",
      caption: `${day(changes.previousStartedAt)} to ${day(resolved.date)}`,
      facts: [
        ...(resolved.facts ?? []),
        `Since the audit of ${fullDay(changes.previousStartedAt)}: ${fixed} page issues fixed, ${added} new, ${still} still open.`,
      ],
      body: (
        <>
          <Tiles
            tiles={[
              { label: "Fixed", value: num(fixed), status: "good" },
              {
                label: "New",
                value: num(added),
                status: added ? "fix" : "good",
              },
              {
                label: "Still open",
                value: num(still),
                status: still ? "room" : "good",
              },
            ]}
          />
          {changes.fixed.length ? (
            <ul className="lst2">
              {changes.fixed.slice(0, 5).map((row) => (
                <li key={row.issueType}>
                  {title(row.issueType)}
                  <span>fixed on {num(row.pages)} pages</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ),
    };
  });
}

/** Chart kit: pages by status, issues by severity, speed per page. */
export async function auditChart(
  ctx: ReportContext,
  metric: "status" | "severity" | "speed",
): Promise<ChartResult> {
  const data = await readAudit(ctx);
  if (!data) return empty(NO_AUDIT);
  const resolved = base(data, ctx);
  if (metric === "status")
    return {
      resolved,
      data: {
        shape: "parts",
        rows: [{ label: day(resolved.date), parts: statusParts(data) }],
      },
    };
  if (metric === "severity")
    return {
      resolved,
      data: {
        shape: "parts",
        rows: [{ label: "Kinds of issue", parts: severityParts(data) }],
      },
    };
  const mobile = scores(data).flatMap((row) =>
    row.mobile === null ? [] : [row.mobile],
  );
  if (mobile.length === 0) return empty("The audit has no speed tests.");
  return {
    resolved,
    data: {
      shape: "buckets",
      label: "Mobile speed score per page",
      buckets: [
        {
          label: "0 to 49",
          count: mobile.filter((s) => s < 50).length,
          color: STATUS_COLORS.fix,
        },
        {
          label: "50 to 89",
          count: mobile.filter((s) => s >= 50 && s < 90).length,
          color: STATUS_COLORS.room,
        },
        {
          label: "90 to 100",
          count: mobile.filter((s) => s >= 90).length,
          color: STATUS_COLORS.good,
        },
      ],
    },
  };
}
