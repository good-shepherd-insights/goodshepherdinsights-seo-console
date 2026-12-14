import { sort } from "remeda";
import { DomainService } from "@/server/features/domain/services/DomainService";
import { getSavedKeywordList } from "@/server/features/domain/services/domainKeywordsPage";
import { ToolRunRepository } from "@/server/features/dashboard/repositories/ToolRunRepository";
import { ProjectContextRepository } from "@/server/features/project-context/repositories/ProjectContextRepository";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import { LOCATIONS, resolveLabsMarket } from "@/shared/keyword-locations";
import { parseResearchTarget } from "@/shared/researchScope";

const hostKey = (domain: string) => {
  const parsed = parseResearchTarget(domain);
  return (parsed.ok ? parsed.target.hostname : domain.trim())
    .toLowerCase()
    .replace(/^www\./, "");
};

// The rankings table shows this many of the site's tracked keywords.
const RANKED_KEYWORDS = 25;

/**
 * The project's site beside each competitor in Context: every saved Domain
 * overview (in the project's market), Backlinks check and newest stored keyword
 * list, and positions on the
 * site's tracked keywords. Reads stored results only; nothing is bought.
 */
async function getComparison(input: {
  projectId: string;
  organizationId: string;
  project: {
    domain: string | null;
    locationCode: number;
    languageCode: string;
  };
}) {
  const { projectId, organizationId, project } = input;
  const market = resolveLabsMarket({}, project);
  const own = project.domain ? hostKey(project.domain) : null;
  const competitors = (
    await ProjectContextRepository.listCompetitors(projectId)
  )
    .map((competitor) => hostKey(competitor.domain))
    // The project's own site is the baseline, never a competitor.
    .filter((domain) => domain !== own);
  const domains = [...(own ? [own] : []), ...competitors];

  const [sites, rankings] = await Promise.all([
    ToolRunRepository.listRuns(projectId, "domain_overview").then((runs) =>
      Promise.all(
        domains.map(async (domain) => {
          const [saved, backlinks, keywordList] = await Promise.all([
            DomainService.listSavedOverviews({
              organizationId,
              projectId,
              domain,
              ...market,
            }),
            ToolRunRepository.listBacklinkSnapshots(projectId, domain),
            getSavedKeywordList({
              organizationId,
              projectId,
              domain,
              ...market,
            }),
          ]);
          // Overviews run before results were saved live only as the dashboard's run.
          const run = runs.find(
            (entry) =>
              hostKey(entry.target) === domain &&
              entry.locationCode === market.locationCode &&
              entry.organicKeywords !== null,
          );
          const overviews = saved.length
            ? saved
            : run
              ? [
                  {
                    organicTraffic: run.organicTraffic,
                    organicKeywords: run.organicKeywords,
                    fetchedAt: run.ranAt,
                  },
                ]
              : [];
          return {
            domain,
            isProject: domain === own,
            overviews: overviews.map((overview) => ({
              organicTraffic: overview.organicTraffic,
              organicKeywords: overview.organicKeywords,
              fetchedAt: overview.fetchedAt,
            })),
            backlinks,
            // The newest stored keyword list, however old; null when never checked.
            keywords: keywordList && {
              fetchedAt: keywordList.fetchedAt,
              rows: keywordList.keywords.map((row) => ({
                keyword: row.keyword,
                position: row.position,
                searchVolume: row.searchVolume,
              })),
            },
          };
        }),
      ),
    ),
    own ? getRankings(projectId, own, new Set(competitors)) : null,
  ]);

  return {
    market: { ...market, name: LOCATIONS[market.locationCode] ?? null },
    sites,
    rankings,
  };
}

/**
 * Positions on the site's tracked keywords, beside each competitor tracked in
 * the same place and language. One device: desktop unless only mobile is tracked.
 */
async function getRankings(
  projectId: string,
  own: string,
  competitors: Set<string>,
) {
  const configs = await RankTrackingRepository.getConfigsForProject(projectId);
  const ownConfig = configs.find((config) => hostKey(config.domain) === own);
  if (!ownConfig) return null;
  const sameMarket = configs.filter(
    (config) =>
      competitors.has(hostKey(config.domain)) &&
      config.locationCode === ownConfig.locationCode &&
      config.languageCode === ownConfig.languageCode &&
      config.locationName === ownConfig.locationName,
  );
  const device = ownConfig.devices === "mobile" ? "mobile" : "desktop";
  const [ownSnapshots, ...competitorSnapshots] = await Promise.all(
    [ownConfig, ...sameMarket].map((config) =>
      RankTrackingRepository.getLatestSnapshotsForKeywords(config.id),
    ),
  );
  const forDevice = <T extends { device: string }>(rows: T[]) =>
    rows.filter((row) => row.device === device);

  const keywords = sort(
    forDevice(ownSnapshots),
    (a, b) =>
      (a.position ?? Number.MAX_SAFE_INTEGER) -
      (b.position ?? Number.MAX_SAFE_INTEGER),
  ).slice(0, RANKED_KEYWORDS);
  const checkedAt = keywords.reduce<string | null>(
    (latest, row) =>
      !latest || row.checkedAt > latest ? row.checkedAt : latest,
    null,
  );
  const positionsBy = sameMarket.map((config, index) => ({
    domain: hostKey(config.domain),
    depth: config.serpDepth,
    byKeyword: new Map(
      forDevice(competitorSnapshots[index]).map((row) => [
        row.keyword.toLowerCase(),
        row.position,
      ]),
    ),
  }));

  return {
    location:
      ownConfig.locationName ?? LOCATIONS[ownConfig.locationCode] ?? null,
    device,
    checkedAt,
    trackedCount: forDevice(ownSnapshots).length,
    depth: {
      [own]: ownConfig.serpDepth,
      ...Object.fromEntries(
        positionsBy.map((entry) => [entry.domain, entry.depth]),
      ),
    } as Record<string, number>,
    rows: keywords.map((row) => ({
      keyword: row.keyword,
      // A position, null when not in the checked results, absent when that site
      // does not track the keyword.
      positions: {
        [own]: row.position,
        ...Object.fromEntries(
          positionsBy.flatMap((entry) => {
            const key = row.keyword.toLowerCase();
            return entry.byKeyword.has(key)
              ? [[entry.domain, entry.byKeyword.get(key) ?? null]]
              : [];
          }),
        ),
      } as Record<string, number | null>,
    })),
  };
}

export type CompetitorComparison = Awaited<ReturnType<typeof getComparison>>;

export const CompetitorsService = { getComparison };
