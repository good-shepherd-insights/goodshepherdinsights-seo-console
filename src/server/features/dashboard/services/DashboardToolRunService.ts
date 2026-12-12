import { sortBy } from "remeda";
import { LocalScanStatus } from "@/shared/local-seo";
import { LocalSeoService } from "@/server/features/local-seo/services/LocalSeoService";
import { getKeywords as getLocalKeywords } from "@/server/features/local-seo/repositories/localKeywordQueries";
import { ProjectContextRepository } from "@/server/features/project-context/repositories/ProjectContextRepository";
import { ToolRunRepository } from "@/server/features/dashboard/repositories/ToolRunRepository";
import type { BacklinksOverviewResult } from "@/server/features/backlinks/services/backlinksOverviewSchema";

const hostKey = (domain: string) =>
  domain
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");

/** Logged after the work it records; a failed write never fails the tool. */
async function quietly(label: string, write: () => Promise<void>) {
  try {
    await write();
  } catch (error) {
    console.error(`dashboard.tool-run.${label} failed:`, error);
  }
}

function recordBacklinksOverview(
  projectId: string,
  overview: BacklinksOverviewResult,
) {
  return quietly("backlinks", async () => {
    // A cached overview is the same result again: keep one snapshot of it.
    // Snapshots are written here only, with ISO timestamps.
    const latest = await ToolRunRepository.getLatestBacklinkSnapshot(
      projectId,
      overview.displayTarget,
    );
    if (
      latest &&
      Date.parse(latest.capturedAt) >= Date.parse(overview.fetchedAt)
    )
      return;
    const { summary } = overview;
    await ToolRunRepository.saveBacklinkSnapshot({
      projectId,
      domain: overview.displayTarget,
      rank: summary.rank,
      backlinks: summary.backlinks,
      referringDomains: summary.referringDomains,
      brokenBacklinks: summary.brokenBacklinks,
      newBacklinks: summary.newBacklinks,
      lostBacklinks: summary.lostBacklinks,
      newReferringDomains: summary.newReferringDomains,
      lostReferringDomains: summary.lostReferringDomains,
      backlinksSpamScore: summary.backlinksSpamScore,
    });
  });
}

/**
 * The latest stored run of each research tool for the Overview dashboard.
 * Reads the database only: it never calls a data provider or uses credits.
 */
async function getLatestRuns(projectId: string, projectDomain: string | null) {
  const [keywordRuns, domainRuns, backlinkRuns, competitors] =
    await Promise.all([
      ToolRunRepository.listRuns(projectId, "keyword_research"),
      ToolRunRepository.listRuns(projectId, "domain_overview"),
      ToolRunRepository.listRuns(projectId, "backlinks"),
      ProjectContextRepository.listCompetitors(projectId),
    ]);
  // The Domain overview and Backlinks cards are about the project's own site:
  // a competitor looked up later must not take its place.
  const competitorHosts = new Set(
    competitors.map((competitor) => hostKey(competitor.domain)),
  );
  const ownRun = <T extends { target: string }>(runs: T[]) =>
    (projectDomain
      ? runs.find((run) => hostKey(run.target) === hostKey(projectDomain))
      : runs.find((run) => !competitorHosts.has(hostKey(run.target)))) ?? null;
  const backlinks = ownRun(backlinkRuns);
  const snapshot = backlinks
    ? await ToolRunRepository.getLatestBacklinkSnapshot(
        projectId,
        backlinks.target,
      )
    : null;
  const domainRunFor = (domain: string) =>
    domainRuns.find((run) => hostKey(run.target) === hostKey(domain)) ?? null;
  return {
    keywordResearch: keywordRuns[0] ?? null,
    domainOverview: ownRun(domainRuns),
    competitors: [
      ...(projectDomain ? [{ domain: projectDomain, isProject: true }] : []),
      ...competitors
        .filter(
          (competitor) =>
            !projectDomain ||
            hostKey(competitor.domain) !== hostKey(projectDomain),
        )
        .map((competitor) => ({ domain: competitor.domain, isProject: false })),
    ].map((entry) => ({ ...entry, run: domainRunFor(entry.domain) })),
    backlinks: backlinks && {
      ...backlinks,
      snapshot: snapshot && {
        rank: snapshot.rank,
        backlinks: snapshot.backlinks,
        referringDomains: snapshot.referringDomains,
        backlinksSpamScore: snapshot.backlinksSpamScore,
        capturedAt: snapshot.capturedAt,
      },
    },
  };
}

/**
 * The project's latest finished Local SEO check: each keyword's summary, and
 * the first keyword's grid. Reads stored results only.
 */
async function getLatestLocalSeo(projectId: string) {
  const trackers = await LocalSeoService.listTrackers(projectId);
  const details = await Promise.all(
    trackers.map((tracker) =>
      LocalSeoService.getTracker(projectId, tracker.id),
    ),
  );
  const latest = sortBy(
    details.flatMap((detail) => {
      const check = detail.checks.find(
        (candidate) =>
          candidate.completedAt &&
          (candidate.status === LocalScanStatus.Completed ||
            candidate.status === LocalScanStatus.Partial),
      );
      return check?.completedAt
        ? [{ detail, check, completedAt: check.completedAt }]
        : [];
    }),
    [(entry) => entry.completedAt, "desc"],
  )[0];
  if (!latest) return null;
  const { detail, check } = latest;
  // Archived keywords still name the scans an earlier check ran for them.
  const keywordNames = new Map(
    (await getLocalKeywords(detail.tracker.id, true)).map((keyword) => [
      keyword.id,
      keyword.keyword,
    ]),
  );
  const scans = detail.scans
    .filter((scan) => scan.checkId === check.id)
    .map((scan) => ({
      scanId: scan.id,
      keyword: keywordNames.get(scan.keywordId) ?? "",
      averageRank: scan.summary?.averageRank ?? null,
      top3Percent: scan.summary?.top3Percent ?? null,
      found: scan.summary?.found ?? 0,
      completed: scan.summary?.completed ?? 0,
    }));
  const first = scans[0];
  const grid = first
    ? (await LocalSeoService.getScan(projectId, first.scanId)).points.map(
        (point) => ({
          id: point.id,
          row: point.row,
          col: point.col,
          rank: point.rank,
          status: point.status,
        }),
      )
    : [];
  return {
    trackerId: detail.tracker.id,
    title: detail.tracker.title,
    address: detail.tracker.address,
    gridSize: detail.tracker.gridSize,
    spacingKm: detail.tracker.spacingKm,
    completedAt: latest.completedAt,
    keywords: scans,
    gridKeyword: first?.keyword ?? null,
    grid,
  };
}

export type DashboardToolRuns = Awaited<ReturnType<typeof getLatestRuns>>;

export const DashboardToolRunService = {
  recordBacklinksOverview,
  getLatestRuns,
  getLatestLocalSeo,
};
