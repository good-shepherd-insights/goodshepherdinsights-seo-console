import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PRINT_DOCUMENT_CSS } from "@/client/components/PrintDocument";
import { ReportRepository } from "@/server/features/reports/repositories/ReportRepository";
import { ReportService } from "@/server/features/reports/services/ReportService";
import type { ReportMetadata } from "@/types/schemas/reports";

// The app's Letter documents (the Action plan, the Site audit report) saved as
// reports, so they list on the Reports page and share through its link. The
// stored page is the same document the PDF prints, sized for any screen.

// Sheets as wide as the screen allows, up to a Letter page.
const SCREEN_CSS = `
html,body{margin:0;background:#f4f4f5}
.wp-screen{padding:24px 0}
.wp-screen .wp-sheet{width:auto;max-width:816px;min-height:0;box-shadow:none;border-radius:12px}
@media print{body>.wp-doc{display:block!important}}
@media (max-width:640px){
  .wp-screen{padding:0}
  .wp-screen .wp-sheet{padding:20px 16px;border-radius:0;margin-bottom:8px}
  .wp-screen .hd{flex-wrap:wrap}
  .wp-screen .hd>span{text-align:left}
  .wp-screen .kp{grid-template-columns:1fr}
  .wp-screen .bars{--lw:120px}
  .wp-screen .tb{font-size:12px!important}
}
`;

// One column: the sheets joined into a single card.
const FLAT_CSS = `
.wp-flat .wp-sheet{margin:0 auto}
.wp-flat .wp-sheet:not(:last-child){border-radius:12px 12px 0 0}
.wp-flat .wp-sheet:not(:first-child){border-radius:0 0 12px 12px;padding-top:0}
`;

const escapeText = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

export function renderDocumentHtml(input: {
  title: string;
  flat?: boolean;
  children: ReactNode;
}): string {
  const body = renderToStaticMarkup(
    <div className={`wp-doc wp-screen${input.flat ? " wp-flat" : ""}`}>
      {input.children}
    </div>,
  );
  const css = `${PRINT_DOCUMENT_CSS}${SCREEN_CSS}${input.flat ? FLAT_CSS : ""}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escapeText(input.title)}</title><style>${css}</style></head><body>${body}</body></html>`;
}

/**
 * Writes a document into the report with this title. With `create` false it
 * only refreshes a report that exists and is older than `updatedAt`. Null when
 * a report the person or an agent saved holds the title.
 */
export async function saveDocumentReport(input: {
  projectId: string;
  organizationId: string;
  userId: string;
  title: string;
  skill: string;
  summary: string;
  html: () => string;
  updatedAt: string;
  create: boolean;
}): Promise<ReportMetadata | null> {
  const found = await ReportRepository.findReportByTitle(
    input.projectId,
    input.title,
  );
  const existing = found
    ? await ReportService.getReport(input.projectId, found.id)
    : null;
  if (existing && existing.skill !== input.skill) return null;
  if (!existing && !input.create) return null;
  if (existing && !input.create && existing.updatedAt >= input.updatedAt) {
    return existing;
  }
  const saved = await ReportService.saveReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    reportId: existing?.id,
    title: input.title,
    summary: input.summary.slice(0, 500),
    html: input.html(),
    skill: input.skill,
    createdBy: "Waypoint",
    createdByUserId: input.userId,
  });
  return ReportService.getReport(input.projectId, saved.reportId);
}
