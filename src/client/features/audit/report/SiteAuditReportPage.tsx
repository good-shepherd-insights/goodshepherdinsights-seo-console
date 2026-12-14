import { useQuery } from "@tanstack/react-query";
import { FileDown, Share2 } from "lucide-react";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import {
  PrintDocumentStyles,
  usePrintDocument,
} from "@/client/components/PrintDocument";
import { QueryError } from "@/client/components/QueryState";
import { SkeletonCard } from "@/client/components/SkeletonPresets";
import { Button } from "@/client/components/ui/button";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { useDocumentShare } from "@/client/features/reports/shared";
import { usesBetterAuthClient } from "@/lib/auth-mode";
import {
  getAuditReportDocument,
  prepareAuditReportShare,
} from "@/serverFunctions/auditReport";
import { AuditStatus } from "@/shared/audit-status";
import { SiteAuditReportDocument } from "./SiteAuditReportDocument";

/**
 * The Site audit report: its Letter pages on screen, and Download PDF to
 * print them. Built from the stored audit only, so opening it costs nothing.
 */
export function SiteAuditReportPage({
  projectId,
  auditId,
}: {
  projectId: string;
  auditId: string;
}) {
  const reportQuery = useQuery({
    queryKey: ["auditReportDocument", projectId, auditId],
    queryFn: () => getAuditReportDocument({ data: { projectId, auditId } }),
    staleTime: 10 * 60_000,
  });
  const projects = useQuery(projectsQueryOptions());
  const businessName =
    projects.data?.find((project) => project.id === projectId)?.name ?? "";
  const document = () =>
    reportQuery.data ? (
      <SiteAuditReportDocument
        data={reportQuery.data}
        businessName={businessName}
      />
    ) : null;
  const pdf = usePrintDocument(document);
  // Share saves this report to the Reports page, then opens its Share dialog.
  // Links need Better Auth accounts (shareAccess.ts), like the Reports page.
  const canShare = usesBetterAuthClient();
  const share = useDocumentShare(projectId, () =>
    prepareAuditReportShare({ data: { projectId, auditId } }),
  );
  const finished = reportQuery.data?.audit.status === AuditStatus.Completed;

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          backLink={
            <BackLink
              to="/p/$projectId/audit"
              params={{ projectId }}
              search={{ auditId }}
            >
              Site audit
            </BackLink>
          }
          title="Site audit report"
          sam="Site audit report"
          description="Pages to share or print, from this audit's stored results."
          actions={
            <>
              <Button
                variant={canShare ? "outline" : "default"}
                disabled={!reportQuery.data}
                onClick={pdf.print}
              >
                <FileDown data-icon="inline-start" />
                Download PDF
              </Button>
              {canShare ? (
                <Button
                  disabled={!finished}
                  title={finished ? undefined : "Share once the audit finishes"}
                  pending={share.pending}
                  onClick={share.open}
                >
                  <Share2 data-icon="inline-start" />
                  Share
                </Button>
              ) : null}
            </>
          }
        />
        {reportQuery.isPending ? (
          <SkeletonCard />
        ) : reportQuery.isError ? (
          <QueryError
            cause={reportQuery.error}
            fallback="We couldn't load this report."
            onRetry={() => void reportQuery.refetch()}
            isRetrying={reportQuery.isFetching}
          />
        ) : (
          // The pages keep their paper size; narrow screens scroll sideways.
          <div className="overflow-x-auto rounded-xl bg-muted/40 py-6">
            <PrintDocumentStyles />
            <div className="wp-doc">{document()}</div>
          </div>
        )}
      </div>
      {pdf.portal}
      {share.dialog}
    </div>
  );
}
