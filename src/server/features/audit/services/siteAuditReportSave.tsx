import { SiteAuditReportDocument } from "@/client/features/audit/report/SiteAuditReportDocument";
import { AuditReportService } from "@/server/features/audit/services/AuditReportService";
import {
  renderDocumentHtml,
  saveDocumentReport,
} from "@/server/features/reports/documentReport";
import { AppError } from "@/server/lib/errors";
import { AuditStatus } from "@/shared/audit-status";

const SITE_AUDIT_REPORT_SKILL = "site-audit-report";

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/**
 * Saves one audit's Site audit report to the Reports page, built from the
 * audit's stored results: the same pages its Report button shows and its PDF
 * prints. Saving it again updates the same report. Nothing is billed.
 */
export async function saveSiteAuditReport(input: {
  projectId: string;
  organizationId: string;
  userId: string;
  auditId: string;
  businessName: string;
}) {
  const data = await AuditReportService.getDocument(
    input.auditId,
    input.projectId,
  );
  if (data.audit.status !== AuditStatus.Completed) {
    throw new AppError(
      "VALIDATION_ERROR",
      "This audit hasn't finished. Its report can be saved once it completes.",
    );
  }
  const host = hostOf(data.audit.startUrl);
  const day = new Date(data.audit.startedAt).toISOString().slice(0, 10);
  const title = `Site audit report · ${host} · ${day}`;
  const report = await saveDocumentReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    userId: input.userId,
    title,
    skill: SITE_AUDIT_REPORT_SKILL,
    summary: `Site audit of ${host}: ${data.audit.pagesCrawled} pages read, ${data.issues.length} issues found.`,
    html: () =>
      renderDocumentHtml({
        title,
        children: (
          <SiteAuditReportDocument
            data={data}
            businessName={input.businessName}
          />
        ),
      }),
    updatedAt: new Date().toISOString(),
    create: true,
  });
  if (!report) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Another report is named "${title}". Rename it on the Reports page, then save again.`,
    );
  }
  return report;
}
