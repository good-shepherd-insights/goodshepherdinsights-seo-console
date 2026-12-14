import { useQuery } from "@tanstack/react-query";
import { BackLink } from "@/client/components/PageHeader";
import { DocumentReportPage } from "@/client/features/reports/DocumentReportPage";
import {
  getDomainOverviewReportDocument,
  prepareDomainOverviewShare,
} from "@/serverFunctions/domain";
import { DomainOverviewReportDocument } from "./DomainOverviewReportDocument";

/** The Domain Overview report, from saved results only: nothing is billed. */
export function DomainOverviewReportPage({
  projectId,
  domain,
  loc,
}: {
  projectId: string;
  domain: string;
  loc: number | undefined;
}) {
  const request = { projectId, domain, locationCode: loc };
  const reportQuery = useQuery({
    queryKey: ["domainOverviewReport", projectId, domain, loc],
    queryFn: () => getDomainOverviewReportDocument({ data: request }),
    staleTime: 10 * 60_000,
  });

  return (
    <DocumentReportPage
      projectId={projectId}
      title="Domain Overview report"
      description={`Pages to share or print, from this saved Domain Overview of ${reportQuery.data?.domain ?? domain}.`}
      backLink={
        <BackLink
          to="/p/$projectId/domain"
          params={{ projectId }}
          search={{ domain, loc }}
        >
          Domain Overview
        </BackLink>
      }
      query={reportQuery}
      document={() =>
        reportQuery.data ? (
          <DomainOverviewReportDocument data={reportQuery.data} />
        ) : null
      }
      prepareShare={() => prepareDomainOverviewShare({ data: request })}
    />
  );
}
