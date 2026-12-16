import { createFileRoute } from "@tanstack/react-router";
import { DomainOverviewReportPage } from "@/client/features/domain/report/DomainOverviewReportPage";
import { pageHead } from "@/client/lib/pageHead";
import { domainSearchSchema } from "@/types/schemas/domain";

export const Route = createFileRoute("/_app/p/$projectId/domain_/report")({
  head: () =>
    pageHead(
      "Domain Overview report",
      "A printable report of a domain's search traffic and top keywords.",
    ),
  validateSearch: domainSearchSchema.pick({ domain: true, loc: true }),
  component: DomainOverviewReportRoute,
});

function DomainOverviewReportRoute() {
  const { projectId } = Route.useParams();
  const { domain = "", loc } = Route.useSearch();
  return (
    <DomainOverviewReportPage
      key={`${projectId}:${domain}:${loc}`}
      projectId={projectId}
      domain={domain}
      loc={loc}
    />
  );
}
