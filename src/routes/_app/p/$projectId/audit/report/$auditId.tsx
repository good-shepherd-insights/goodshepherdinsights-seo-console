import { createFileRoute } from "@tanstack/react-router";
import { SiteAuditReportPage } from "@/client/features/audit/report/SiteAuditReportPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute(
  "/_app/p/$projectId/audit/report/$auditId",
)({
  head: () => pageHead("Site audit report"),
  component: SiteAuditReportRoute,
});

function SiteAuditReportRoute() {
  const { projectId, auditId } = Route.useParams();
  return (
    <SiteAuditReportPage
      key={`${projectId}:${auditId}`}
      projectId={projectId}
      auditId={auditId}
    />
  );
}
