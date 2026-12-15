import { AppError } from "@/server/lib/errors";
import { BingConnectionRepository } from "./BingConnectionRepository";
import {
  bingCrawlIssues,
  bingListSites,
  bingSiteSummary,
  bingTopPages,
  bingTopQueries,
} from "./bingClient";
import {
  BingReconnectError,
  getBingAccessToken,
  getBingOAuthConfig,
} from "./bingOAuth";

/** A refused or lost grant asks for a reconnect instead of failing. */
async function withToken<T>(
  projectId: string,
  read: (token: string, siteUrl: string | null) => Promise<T>,
): Promise<{ status: "ok"; data: T } | { status: "reconnect" }> {
  const connection = await BingConnectionRepository.getByProjectId(projectId);
  if (!connection) throw new AppError("NOT_FOUND", "Bing is not connected.");
  try {
    const token = await getBingAccessToken(connection);
    return { status: "ok", data: await read(token, connection.siteUrl) };
  } catch (error) {
    if (error instanceof BingReconnectError) return { status: "reconnect" };
    throw error;
  }
}

async function getStatus(projectId: string) {
  const [connection, config] = await Promise.all([
    BingConnectionRepository.getByProjectId(projectId),
    getBingOAuthConfig(),
  ]);
  return {
    configured: config !== null,
    linked: connection !== null,
    siteUrl: connection?.siteUrl ?? null,
  };
}

function listSites(projectId: string) {
  return withToken(projectId, (token) => bingListSites(token));
}

/** Only a verified site of the signed-in Bing account can be picked. */
async function setSite(projectId: string, siteUrl: string) {
  const result = await withToken(projectId, async (token) => {
    const sites = await bingListSites(token);
    if (!sites.some((site) => site.siteUrl === siteUrl && site.verified)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "That site is not verified in this Bing account.",
      );
    }
    await BingConnectionRepository.setSite(projectId, siteUrl);
  });
  return result.status;
}

function disconnect(projectId: string) {
  return BingConnectionRepository.deleteByProjectId(projectId);
}

/** Totals, top queries and pages, and crawl problems for the picked site. */
function getReport(projectId: string) {
  return withToken(projectId, async (token, siteUrl) => {
    if (!siteUrl) throw new AppError("NOT_FOUND", "No Bing site is picked.");
    const summary = await bingSiteSummary(token, siteUrl);
    const [queries, pages, crawlIssues] = await Promise.all([
      bingTopQueries(token, siteUrl, summary.window),
      bingTopPages(token, siteUrl, summary.window),
      bingCrawlIssues(token, siteUrl),
    ]);
    return { siteUrl, summary, queries, pages, crawlIssues };
  });
}

export const BingService = {
  getStatus,
  listSites,
  setSite,
  disconnect,
  getReport,
};
