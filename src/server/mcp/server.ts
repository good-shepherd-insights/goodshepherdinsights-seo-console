import { DASHBOARD_URL, PRODUCT_NAME } from "@/shared/branding";
import {
  getAiVisibilityTrackerTool,
  generateAiVisibilityPromptsTool,
  researchAiVisibilityPromptsTool,
  completeAiResearchSetupTool,
  saveAiVisibilityTrackerTool,
  estimateAiVisibilityCostTool,
  setAiVisibilityScheduleTool,
  runAiVisibilityCheckTool,
  getAiVisibilityRunTool,
  getAiVisibilityResultsTool,
  getAiVisibilityAnswerTool,
  getAiVisibilitySourcesTool,
  getAiVisibilityTrendTool,
  exportAiVisibilityDataTool,
} from "@/server/mcp/tools/ai-visibility-tools";
import { McpServer } from "@modelcontextprotocol/server";
import { MCP_AUTH_CONTEXT_PROP, type McpProps } from "@/server/mcp/context";
import {
  MAX_TOOL_INPUT_ELEMENTS,
  registerOpenSeoTool,
  type OpenSeoToolDefinition,
  type ToolSchema,
} from "@/server/mcp/tool-definition";
import { submitIndexNowUrlsTool } from "@/server/mcp/tools/submit-indexnow-urls";
import { getBacklinksOverviewTool } from "@/server/mcp/tools/get-backlinks-overview";
import { getBacklinksProfileTool } from "@/server/mcp/tools/get-backlinks-profile";
import { buildDisavowFileTool } from "@/server/mcp/tools/build-disavow-file";
import { getDomainKeywordSuggestionsTool } from "@/server/mcp/tools/get-domain-keyword-suggestions";
import { getDomainOverviewTool } from "@/server/mcp/tools/get-domain-overview";
import { addRankTrackingKeywordsTool } from "@/server/mcp/tools/add-rank-tracking-keywords";
import { createRankTrackerTool } from "@/server/mcp/tools/create-rank-tracker";
import { estimateRankTrackerCostTool } from "@/server/mcp/tools/estimate-rank-tracker-cost";
import { getRankHistoryTool } from "@/server/mcp/tools/get-rank-history";
import * as history from "@/server/mcp/tools/history-tools";
import { getRankTrackerTool } from "@/server/mcp/tools/get-rank-tracker";
import { removeRankTrackingKeywordsTool } from "@/server/mcp/tools/remove-rank-tracking-keywords";
import { pinRankTrackingKeywordsTool } from "@/server/mcp/tools/pin-rank-tracking-keywords";
import { runRankTrackerTool } from "@/server/mcp/tools/run-rank-tracker";
import { searchSerpLocationsTool } from "@/server/mcp/tools/search-serp-locations";
import { getSerpResultsTool } from "@/server/mcp/tools/get-serp-results";
import {
  crawlWebsiteTool,
  mapWebsiteTool,
  searchWebTool,
} from "@/server/mcp/tools/web-research-tools";
import { scrapePageTool } from "@/server/mcp/tools/scrape-page-tool";
import {
  getBrandProfileTool,
  searchNewsTool,
} from "@/server/mcp/tools/company-research-tools";
import {
  enrichPersonTool,
  searchPeopleTool,
} from "@/server/mcp/tools/people-research-tools";
import {
  getWebsiteStyleguideTool,
  researchWebTool,
  searchCompaniesTool,
} from "@/server/mcp/tools/web-insights-tools";
import {
  getGoogleAnalyticsAudienceBreakdownTool,
  getGoogleAnalyticsEcommercePerformanceTool,
  getGoogleAnalyticsKeyEventsTool,
  getGoogleAnalyticsMeasurementHealthTool,
  getGoogleAnalyticsRealtimeTool,
  runGoogleAnalyticsReportTool,
  getGoogleAnalyticsOrganicLandingPagesTool,
  getGoogleAnalyticsOrganicOverviewTool,
  getGoogleAnalyticsPagePerformanceTool,
  getGoogleAnalyticsSiteSearchTool,
  getGoogleAnalyticsTrafficAcquisitionTool,
  getSearchOpportunitiesTool,
} from "@/server/mcp/tools/google-analytics-tools";
import { createProjectTool } from "@/server/mcp/tools/create-project";
import {
  listGoogleAnalyticsPropertiesTool,
  listSearchConsoleSitesTool,
  setGoogleAnalyticsPropertyTool,
  setSearchConsoleSiteTool,
} from "@/server/mcp/tools/google-connection-tools";
import { listProjectsTool } from "@/server/mcp/tools/list-projects";
import {
  researchProjectWebsiteTool,
  saveProjectWebsiteSetupTool,
} from "@/server/mcp/tools/project-website";
import {
  getProjectContextTool,
  updateProjectContextTool,
} from "@/server/mcp/tools/project-context";
import { listSavedKeywordsTool } from "@/server/mcp/tools/list-saved-keywords";
import { removeSavedKeywordsTool } from "@/server/mcp/tools/remove-saved-keywords";
import { updateAiResearchKeywordsTool } from "@/server/mcp/tools/update-ai-research-keywords";
import { listAiResearchKeywordsTool } from "@/server/mcp/tools/list-ai-research-keywords";
import {
  findSerpCompetitorsTool,
  getGoogleBusinessQuestionsTool,
  getKeywordMetricsTool,
  getLocalSerpResultsTool,
  getRankedKeywordsTool,
  searchLocalBusinessesTool,
} from "@/server/mcp/tools/dataforseo-research-tools";
import {
  getBusinessProfileTool,
  getBusinessReviewsTool,
  getBusinessUpdatesTool,
  getLocalRankGridTool,
  listBusinessCategoriesTool,
} from "@/server/mcp/tools/local-seo-tools";
import { getLocalTrackerTool } from "@/server/mcp/tools/get-local-tracker";
import {
  getDashboardBacklinksTool,
  getDashboardNewKeywordsTool,
} from "@/server/mcp/tools/dashboard-tools";
import {
  deleteReportTool,
  getReportTool,
  listReportsTool,
  saveReportTool,
} from "@/server/mcp/tools/report-tools";
import { setReportSharingTool } from "@/server/mcp/tools/report-sharing-tools";
import {
  deleteReportTemplateTool,
  listReportTemplatesTool,
  saveReportTemplateTool,
} from "@/server/mcp/tools/report-template-tools";
import {
  getBlockReportDataTool,
  listReportBlocksTool,
  makeBlockReportTool,
} from "@/server/mcp/tools/block-report-tools";
import { getSuggestedKeywordsTool } from "@/server/mcp/tools/get-suggested-keywords";
import { researchKeywordsTool } from "@/server/mcp/tools/research-keywords";
import { saveKeywordsTool } from "@/server/mcp/tools/save-keywords";
import {
  getSearchConsolePerformanceTool,
  inspectUrlsTool,
} from "@/server/mcp/tools/search-console-tools";
import {
  getAuditIssuesTool,
  getAuditLighthouseTool,
  getAuditPagesTool,
  getAuditStatusTool,
  runSiteAuditTool,
} from "@/server/mcp/tools/site-audit-tools";
import {
  deleteSiteAuditTool,
  listSiteAuditsTool,
} from "@/server/mcp/tools/site-audit-cleanup-tools";
import { whoamiTool } from "@/server/mcp/tools/whoami";
import { explorePromptTool } from "@/server/mcp/tools/explore-prompt";
import { getSavedPromptExplorerTool } from "@/server/mcp/tools/get-saved-prompt-explorer";
import { getActionPlanTool } from "@/server/mcp/tools/get-action-plan";
import {
  buildActionPlanTool,
  saveSiteAuditReportTool,
} from "@/server/mcp/tools/report-document-tools";
import { lookupBrandTool } from "@/server/mcp/tools/lookup-brand";
import { registerWidgetResource } from "@/server/mcp/widget-resource";
import {
  showSearchConsolePerformanceTool,
  showSerpResultsTool,
} from "@/server/mcp/tools/widget-tools";

/**
 * Every OpenSEO tool, in order. Each caller registers them its own way: the
 * MCP server here, and the Every App gateway's tool catalog
 * (src/server/everyapp/tools.ts), so a new tool reaches both.
 */
export function registerOpenSeoTools(
  register: <Input extends ToolSchema>(
    tool: OpenSeoToolDefinition<Input>,
  ) => void,
) {
  register(whoamiTool);
  register(listProjectsTool);
  register(createProjectTool);
  register(researchProjectWebsiteTool);
  register(saveProjectWebsiteSetupTool);
  register(getProjectContextTool);
  register(updateProjectContextTool);
  register(listSavedKeywordsTool);
  register(removeSavedKeywordsTool);
  register(getSuggestedKeywordsTool);
  register(researchKeywordsTool);
  register(saveKeywordsTool);
  register(getDomainOverviewTool);
  register(getDomainKeywordSuggestionsTool);
  register(getBacklinksOverviewTool);
  register(getBacklinksProfileTool);
  register(getDashboardBacklinksTool);
  register(buildDisavowFileTool);
  register(getSerpResultsTool);
  register(searchSerpLocationsTool);
  register(searchWebTool);
  register(scrapePageTool);
  register(mapWebsiteTool);
  register(crawlWebsiteTool);
  register(researchWebTool);
  register(searchNewsTool);
  register(getBrandProfileTool);
  register(getWebsiteStyleguideTool);
  register(searchCompaniesTool);
  register(searchPeopleTool);
  register(enrichPersonTool);
  register(getAiVisibilityTrackerTool);
  register(explorePromptTool);
  register(getSavedPromptExplorerTool);
  register(getActionPlanTool);
  register(buildActionPlanTool);
  register(lookupBrandTool);
  register(generateAiVisibilityPromptsTool);
  register(researchAiVisibilityPromptsTool);
  register(completeAiResearchSetupTool);
  register(listAiResearchKeywordsTool);
  register(updateAiResearchKeywordsTool);
  register(saveAiVisibilityTrackerTool);
  register(estimateAiVisibilityCostTool);
  register(setAiVisibilityScheduleTool);
  register(runAiVisibilityCheckTool);
  register(getAiVisibilityRunTool);
  register(getAiVisibilityResultsTool);
  register(getAiVisibilityAnswerTool);
  register(getAiVisibilitySourcesTool);
  register(getAiVisibilityTrendTool);
  register(exportAiVisibilityDataTool);
  register(createRankTrackerTool);
  register(getRankTrackerTool);
  register(getRankHistoryTool);
  register(history.getKeywordVolumeHistoryTool);
  register(history.getKeywordRankingHistoryTool);
  register(history.getBacklinkHistoryTool);
  register(history.getSearchConsoleHistoryTool);
  register(history.getAnalyticsHistoryTool);
  register(addRankTrackingKeywordsTool);
  register(removeRankTrackingKeywordsTool);
  register(pinRankTrackingKeywordsTool);
  register(estimateRankTrackerCostTool);
  register(runRankTrackerTool);
  register(getRankedKeywordsTool);
  register(findSerpCompetitorsTool);
  register(searchLocalBusinessesTool);
  register(getLocalSerpResultsTool);
  register(getGoogleBusinessQuestionsTool);
  register(getBusinessProfileTool);
  register(getBusinessReviewsTool);
  register(getBusinessUpdatesTool);
  register(listBusinessCategoriesTool);
  register(getLocalRankGridTool);
  register(getLocalTrackerTool);
  register(getKeywordMetricsTool);
  register(listSearchConsoleSitesTool);
  register(setSearchConsoleSiteTool);
  register(getSearchConsolePerformanceTool);
  register(getDashboardNewKeywordsTool);
  register(inspectUrlsTool);
  register(submitIndexNowUrlsTool);
  register(listGoogleAnalyticsPropertiesTool);
  register(setGoogleAnalyticsPropertyTool);
  register(getGoogleAnalyticsOrganicLandingPagesTool);
  register(getGoogleAnalyticsPagePerformanceTool);
  register(getGoogleAnalyticsKeyEventsTool);
  register(getSearchOpportunitiesTool);
  register(getGoogleAnalyticsOrganicOverviewTool);
  register(getGoogleAnalyticsTrafficAcquisitionTool);
  register(getGoogleAnalyticsMeasurementHealthTool);
  register(getGoogleAnalyticsRealtimeTool);
  register(runGoogleAnalyticsReportTool);
  register(getGoogleAnalyticsEcommercePerformanceTool);
  register(getGoogleAnalyticsSiteSearchTool);
  register(getGoogleAnalyticsAudienceBreakdownTool);
  register(runSiteAuditTool);
  register(listSiteAuditsTool);
  register(deleteSiteAuditTool);
  register(getAuditStatusTool);
  register(getAuditIssuesTool);
  register(getAuditPagesTool);
  register(getAuditLighthouseTool);
  register(saveReportTool);
  register(saveSiteAuditReportTool);
  register(listReportsTool);
  register(getReportTool);
  register(setReportSharingTool);
  register(deleteReportTool);
  register(listReportTemplatesTool);
  register(saveReportTemplateTool);
  register(listReportBlocksTool);
  register(getBlockReportDataTool);
  register(makeBlockReportTool);
  register(deleteReportTemplateTool);
}

export function createOpenSeoMcpServer(
  authProps: McpProps,
  supportsApps = false,
) {
  const server = new McpServer(
    {
      name: `${PRODUCT_NAME} MCP`,
      title: PRODUCT_NAME,
      version: "0.0.12",
      description:
        "SEO research tools for AI agents: keyword research and metrics, SERP and local SERP results, domain and backlink analysis, rank tracking, and Google Search Console performance.",
      websiteUrl: DASHBOARD_URL,
      icons: [
        {
          src: `${DASHBOARD_URL}/android-chrome-512x512.png`,
          mimeType: "image/png",
          sizes: ["512x512"],
        },
      ],
    },
    {
      // The tool list is fixed per request and no list_changed notification
      // is ever published, so don't advertise the capability — modern clients
      // use it to decide whether to open a subscriptions/listen stream.
      // Without the pre-declaration, registerTool defaults it to true.
      capabilities: { tools: { listChanged: false } },
      maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS,
      // ChatGPT's directory review keeps serving the last approved
      // instructions until a change passes, and this is the approved text.
      // Edit it only alongside a planned review.
      instructions:
        `${PRODUCT_NAME} research tools use credits. Proceed with normal focused research, but ask the user for confirmation before planned batches over 2,000 credits. ${PRODUCT_NAME} cannot purchase credits or charge cards. Explain unsupported purchase requests without promoting subscriptions, upgrades or credit purchases, or directing users to checkout.` +
        (authProps[MCP_AUTH_CONTEXT_PROP].guestClaimToken
          ? ` This connection uses a guest ${PRODUCT_NAME} account: the user connected without signing up. It has the same free credits as a new account. Adding credits, connecting Google Search Console or Google Analytics, and using the ${PRODUCT_NAME} web app need a full account; whoami gives the link that creates one; signing up in the browser that connected ${PRODUCT_NAME} keeps the user's projects and this connection.`
          : ""),
    },
  );

  const register = <Input extends ToolSchema>(
    tool: OpenSeoToolDefinition<Input>,
  ) => registerOpenSeoTool(server, tool, authProps, supportsApps);

  if (supportsApps) {
    registerWidgetResource(server);
    register(showSerpResultsTool);
    register(showSearchConsolePerformanceTool);
  }

  registerOpenSeoTools(register);

  return server;
}
