import { DomainOverviewReportDocument } from "@/client/features/domain/report/DomainOverviewReportDocument";
import { DomainService } from "@/server/features/domain/services/DomainService";
import { getSavedKeywordList } from "@/server/features/domain/services/domainKeywordsPage";
import { getSavedPagesList } from "@/server/features/domain/services/domainPagesPage";
import {
  renderDocumentHtml,
  saveDocumentReport,
} from "@/server/features/reports/documentReport";
import { AppError } from "@/server/lib/errors";
import { parseResearchTargetOrThrow } from "@/server/lib/domainUtils";
import { LOCATIONS } from "@/shared/keyword-locations";

const DOMAIN_OVERVIEW_REPORT_SKILL = "domain-overview-report";
const TOP = 10;

type Market = {
  organizationId: string;
  projectId: string;
  domain: string;
  locationCode: number;
  languageCode: string;
};

/**
 * A site's Domain Overview report: its newest saved overview, keyword list
 * and page list in this market. Reads the database only; nothing is billed.
 */
export async function getDomainOverviewReport(market: Market) {
  const domain = parseResearchTargetOrThrow(market.domain).hostname;
  const request = { ...market, domain };
  const [overviews, keywords, pages] = await Promise.all([
    DomainService.listSavedOverviews(request),
    getSavedKeywordList(request),
    getSavedPagesList(request),
  ]);
  const overview = overviews.at(-1);
  if (!overview) {
    throw new AppError(
      "NOT_FOUND",
      "This site has no saved Domain Overview in this area yet. Look it up in Domain Overview first.",
    );
  }
  return {
    domain,
    area: LOCATIONS[market.locationCode] ?? null,
    savedAt: overview.fetchedAt,
    organicTraffic: overview.organicTraffic,
    organicKeywords: overview.organicKeywords,
    pagesTotal: pages?.totalCount ?? null,
    keywords: keywords?.keywords.slice(0, TOP) ?? [],
    pages: pages?.pages.slice(0, TOP) ?? [],
  };
}

export type DomainOverviewReportData = Awaited<
  ReturnType<typeof getDomainOverviewReport>
>;

/**
 * Saves a site's Domain Overview report to the Reports page, so it shares
 * through the Reports Share dialog. Saving it again updates the same report.
 */
export async function saveDomainOverviewReport(
  input: Market & { userId: string },
) {
  const data = await getDomainOverviewReport(input);
  const title = `Domain overview · ${data.domain}`;
  const report = await saveDocumentReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    userId: input.userId,
    title,
    skill: DOMAIN_OVERVIEW_REPORT_SKILL,
    summary: `Domain overview of ${data.domain}${data.area ? ` in ${data.area}` : ""}.`,
    html: () =>
      renderDocumentHtml({
        title,
        children: <DomainOverviewReportDocument data={data} />,
      }),
    updatedAt: new Date().toISOString(),
    create: true,
  });
  if (!report) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Another report is named "${title}". Rename it on the Reports page, then share again.`,
    );
  }
  return report;
}
