import { useQuery } from "@tanstack/react-query";
import { BackLink } from "@/client/components/PageHeader";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { DocumentReportPage } from "@/client/features/reports/DocumentReportPage";
import {
  getAuditReportDocument,
  prepareAuditReportShare,
} from "@/serverFunctions/auditReport";
import { AuditStatus } from "@/shared/audit-status";
import { SiteAuditReportDocument } from "./SiteAuditReportDocument";

/** The Site audit report, from the stored audit only. */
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
  const finished = reportQuery.data?.audit.status === AuditStatus.Completed;

  return (
    <DocumentReportPage
      projectId={projectId}
      title="Site audit report"
      description="Pages to share or print, from this audit's stored results."
      backLink={
        <BackLink
          to="/p/$projectId/audit"
          params={{ projectId }}
          search={{ auditId }}
        >
          Site audit
        </BackLink>
      }
      query={reportQuery}
      document={() =>
        reportQuery.data ? (
          <SiteAuditReportDocument
            data={reportQuery.data}
            businessName={businessName}
          />
        ) : null
      }
      prepareShare={() =>
        prepareAuditReportShare({ data: { projectId, auditId } })
      }
      shareBlocked={finished ? undefined : "Share once the audit finishes"}
    />
  );
}
