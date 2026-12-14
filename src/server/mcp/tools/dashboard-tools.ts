import { z } from "zod";
import { DashboardSiteService } from "@/server/features/dashboard/services/DashboardSiteService";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import {
  formatMcpTable,
  positionCell,
  sectionTableBudget,
  type McpTableColumn,
} from "@/server/mcp/table";

const inputSchema = { projectId: projectIdSchema } as const;
type Args = z.infer<z.ZodObject<typeof inputSchema>>;

type Backlinks = NonNullable<
  Awaited<ReturnType<typeof DashboardToolRunService.getLatestRuns>>["backlinks"]
>;
type DomainRow = Backlinks["rows"][number];

const DOMAIN_COLUMNS: McpTableColumn<DomainRow>[] = [
  { header: "referring domain", value: (row) => row.label },
  { header: "backlinks", value: (row) => row.backlinks },
  { header: "rank", value: (row) => row.rank },
  { header: "spam score", value: (row) => row.spamScore },
];

export const getDashboardBacklinksTool = {
  name: "get_dashboard_backlinks",
  config: {
    title: "Get dashboard backlinks",
    description:
      "Read the latest Backlinks result saved for the project's own website, as the dashboard's Backlinks card shows it: rank, backlinks, referring domains and spam score, and the top referring domains, with savedAt, when it was fetched. Stored results only: uses no credits and never runs a new check, so results can be old; null when Backlinks was never run for the site. For a fresh or fuller backlink profile, use get_backlinks_profile, which uses credits.",
    inputSchema,
    outputSchema: z.looseObject({
      backlinks: looseObjectOutputSchema.nullable(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    const meta = buildProjectMeta(
      context,
      args.projectId,
      `/p/${args.projectId}`,
    );
    const domain = context.project.domain;
    const backlinks = domain
      ? (await DashboardToolRunService.getLatestRuns(args.projectId, domain))
          .backlinks
      : null;
    const counts = backlinks?.snapshot;
    return mcpResponse({
      text: !domain
        ? "This project has no website yet, so no backlinks were checked. Add the website in the project's settings."
        : !backlinks
          ? "No Backlinks result is saved for this website yet. Open Backlinks to run one; it uses credits."
          : [
              `Latest saved Backlinks result for ${backlinks.target}, fetched ${backlinks.ranAt}.`,
              counts
                ? `Rank ${counts.rank ?? "—"}, ${counts.backlinks ?? "—"} backlinks, ${counts.referringDomains ?? "—"} referring domains, spam score ${counts.backlinksSpamScore ?? "—"}.`
                : null,
              backlinks.rows.length
                ? `Top referring domains:\n${formatMcpTable(backlinks.rows, DOMAIN_COLUMNS, sectionTableBudget(1))}`
                : "No referring domains saved.",
            ]
              .filter(Boolean)
              .join("\n\n"),
      meta,
      structuredContent: { backlinks },
    });
  }),
};

type QueryRow = {
  query: string;
  clicks: number;
  impressions: number;
  position: number;
};

const QUERY_COLUMNS: McpTableColumn<QueryRow>[] = [
  { header: "query", value: (row) => row.query },
  { header: "clicks", value: (row) => row.clicks },
  { header: "impressions", value: (row) => row.impressions },
  { header: "position", value: (row) => row.position, format: positionCell },
];

export const getDashboardNewKeywordsTool = {
  name: "get_dashboard_new_keywords",
  config: {
    title: "Get dashboard new keywords",
    description:
      "Read the dashboard's New keywords card: Google Search Console queries with at least 10 impressions in the last 7 days that had none in the 28 days before, top 25 by impressions. Search Console data only: uses no credits. Results are kept for a day. For other Search Console questions, use get_search_console_performance.",
    inputSchema,
    outputSchema: z.looseObject({
      connected: z.boolean(),
      hasSearchData: z.boolean(),
      rows: z.array(looseObjectOutputSchema),
      startDate: z.string(),
      endDate: z.string(),
      baselineStartDate: z.string(),
      fetchedAt: z.string(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    const result = await DashboardSiteService.getEmergingQueries(
      args.projectId,
      context.billing.organizationId,
    );
    const { value } = result;
    const text = !value.connected
      ? "Google Search Console isn't connected for this project, so there are no new keywords to show. Connect it in the project's Settings → Integrations."
      : !value.hasSearchData
        ? `Search Console has no search data for ${value.startDate} to ${value.endDate} yet.`
        : value.rows.length === 0
          ? `No new keywords from ${value.startDate} to ${value.endDate}: no query with 10+ impressions was new against ${value.baselineStartDate} onward.`
          : `New keywords from ${value.startDate} to ${value.endDate}, absent from ${value.baselineStartDate} until then (checked ${result.fetchedAt}${result.stale ? ", an older result: the refresh failed" : ""}):\n${formatMcpTable(value.rows, QUERY_COLUMNS)}`;
    return mcpResponse({
      text,
      meta: buildProjectMeta(context, args.projectId, `/p/${args.projectId}`),
      structuredContent: { ...value, fetchedAt: result.fetchedAt },
    });
  }),
};
