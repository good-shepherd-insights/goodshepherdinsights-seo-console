import { z } from "zod";
import { HistoryReadRepository } from "@/server/features/history/HistoryReadRepository";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { formatMcpTable } from "@/server/mcp/table";

// Reads of the project's stored history: every paid lookup and the daily
// Google sync keep their results (features/history), and these return them
// over time. They use no credits and call no provider.

const DAY_MS = 86_400_000;

const readOnly = {
  readOnlyHint: true,
  openWorldHint: false,
  destructiveHint: false,
} as const;

const limitSchema = z
  .number()
  .int()
  .min(1)
  .max(5000)
  .optional()
  .describe("Most rows to return. Defaults to 1000.");

const dateSchema = z.iso.date();

const dateRangeSchema = {
  startDate: dateSchema
    .optional()
    .describe("First day (YYYY-MM-DD). Defaults to 90 days before endDate."),
  endDate: dateSchema.optional().describe("Last day. Defaults to yesterday."),
};

const keywordsSchema = z
  .array(z.string().trim().min(1))
  .min(1)
  // D1 binds at most 100 values per statement, the other filters included.
  .max(90)
  .describe("Keywords, matched without regard to case.");

const nullableInt = z.number().int().nullable();
const nullableNumber = z.number().nullable();

function rowsOutput(row: z.ZodRawShape, extra: z.ZodRawShape = {}) {
  return z
    .object({
      rows: z.array(z.object(row).passthrough()),
      ...extra,
      ...optionalMetaOutputSchema,
    })
    .passthrough();
}

function dateRange(args: { startDate?: string; endDate?: string }) {
  const endDate =
    args.endDate ?? new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
  const startDate =
    args.startDate ??
    new Date(Date.parse(endDate) - 90 * DAY_MS).toISOString().slice(0, 10);
  return { startDate, endDate };
}

/** The rows as a table under a heading, and as structured rows. */
function historyResponse<Row extends Record<string, unknown>>(
  context: { baseUrl: string },
  projectId: string,
  heading: string,
  rows: Row[],
  extra: Record<string, unknown> = {},
) {
  const columns = Object.keys(rows[0] ?? {}).map((header) => ({
    header,
    value: (row: Row) => row[header],
  }));
  return mcpResponse({
    text: [
      heading,
      rows.length > 0
        ? formatMcpTable(rows, columns)
        : "No stored history matches. It fills in as this project's lookups run.",
    ].join("\n"),
    meta: buildProjectMeta(context, projectId),
    structuredContent: { rows, ...extra },
  });
}

const keywordVolumeInput = {
  projectId: projectIdSchema,
  keywords: keywordsSchema,
  locationCode: z.number().int().optional().describe("Only this market."),
  languageCode: z.string().optional().describe("Only this language."),
  limit: limitSchema,
} as const;

export const getKeywordVolumeHistoryTool = {
  name: "get_keyword_volume_history",
  config: {
    title: "Get keyword volume history",
    description:
      "Google's monthly search volume for keywords this project has researched, one row per keyword, market and month, oldest month first. A row's locationName is empty for a country-wide figure. Uses no credits.",
    inputSchema: keywordVolumeInput,
    outputSchema: rowsOutput({
      keyword: z.string(),
      locationCode: z.number().int(),
      locationName: z.string(),
      languageCode: z.string(),
      month: z.string(),
      searchVolume: nullableInt,
    }),
    annotations: readOnly,
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof keywordVolumeInput>>, context) => {
      const rows = await HistoryReadRepository.keywordVolumes({
        ...args,
        limit: args.limit ?? 1000,
      });
      return historyResponse(
        context,
        args.projectId,
        "Monthly search volume:",
        rows,
      );
    },
  ),
};

const rankingInput = {
  projectId: projectIdSchema,
  domain: z.string().trim().min(1).describe("The domain, e.g. example.com."),
  keywords: keywordsSchema.optional(),
  since: dateSchema
    .optional()
    .describe("Only lookups on or after this date (YYYY-MM-DD)."),
  limit: limitSchema,
} as const;

export const getKeywordRankingHistoryTool = {
  name: "get_keyword_ranking_history",
  config: {
    title: "Get keyword ranking history",
    description:
      "A domain's Google positions for its ranked keywords at each stored lookup, by keyword then date. Rows come from past ranked-keywords lookups of that domain in this project; rank trackers keep their own history (get_rank_history). Uses no credits.",
    inputSchema: rankingInput,
    outputSchema: rowsOutput({
      keyword: z.string(),
      locationCode: z.number().int(),
      languageCode: z.string(),
      capturedAt: z.string(),
      position: nullableInt,
      url: z.string().nullable(),
      searchVolume: nullableInt,
      traffic: nullableNumber,
    }),
    annotations: readOnly,
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof rankingInput>>, context) => {
      const rows = await HistoryReadRepository.keywordRankings({
        ...args,
        limit: args.limit ?? 1000,
      });
      return historyResponse(
        context,
        args.projectId,
        `Ranking history for ${args.domain}:`,
        rows,
      );
    },
  ),
};

const backlinkInput = {
  projectId: projectIdSchema,
  target: z
    .string()
    .trim()
    .min(1)
    .describe("The domain or page whose backlink history was looked up."),
} as const;

export const getBacklinkHistoryTool = {
  name: "get_backlink_history",
  config: {
    title: "Get backlink history",
    description:
      "A site's backlinks and referring domains per month, with links and domains gained and lost, oldest month first, as stored from past backlink history lookups in this project. Uses no credits.",
    inputSchema: backlinkInput,
    outputSchema: rowsOutput({
      month: z.string(),
      rank: nullableInt,
      backlinks: nullableInt,
      referringDomains: nullableInt,
      newBacklinks: nullableInt,
      lostBacklinks: nullableInt,
      newReferringDomains: nullableInt,
      lostReferringDomains: nullableInt,
    }),
    annotations: readOnly,
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof backlinkInput>>, context) =>
      historyResponse(
        context,
        args.projectId,
        `Backlinks per month for ${args.target}:`,
        await HistoryReadRepository.backlinkMonths(args),
      ),
  ),
};

const searchConsoleInput = {
  projectId: projectIdSchema,
  ...dateRangeSchema,
  groupBy: z
    .enum(["date", "page", "query"])
    .optional()
    .describe("One row per day (default), page or query."),
  limit: limitSchema,
} as const;

export const getSearchConsoleHistoryTool = {
  name: "get_search_console_history",
  config: {
    title: "Get Search Console history",
    description:
      "Search Console clicks, impressions, CTR and average position from the project's stored daily history, which goes back further than Google keeps. One row per day (by date), or per page or query (most clicks first). The history is kept per query, so totals leave out the anonymized queries Google does not report and read lower than Search Console's own totals. Uses no credits.",
    inputSchema: searchConsoleInput,
    outputSchema: rowsOutput(
      {
        key: z.string(),
        clicks: z.number(),
        impressions: z.number(),
        ctr: nullableNumber,
        position: nullableNumber,
      },
      { startDate: z.string(), endDate: z.string() },
    ),
    annotations: readOnly,
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof searchConsoleInput>>, context) => {
      const range = dateRange(args);
      const totals = await HistoryReadRepository.searchConsoleTotals({
        projectId: args.projectId,
        ...range,
        groupBy: args.groupBy ?? "date",
        limit: args.limit ?? 1000,
      });
      const rows = totals.map(({ positionTimesImpressions, ...row }) => ({
        ...row,
        ctr: row.impressions > 0 ? row.clicks / row.impressions : null,
        position:
          row.impressions > 0
            ? positionTimesImpressions / row.impressions
            : null,
      }));
      return historyResponse(
        context,
        args.projectId,
        `Search Console, ${range.startDate} to ${range.endDate}:`,
        rows,
        range,
      );
    },
  ),
};

const analyticsInput = {
  projectId: projectIdSchema,
  ...dateRangeSchema,
  groupBy: z
    .enum(["date", "landingPage"])
    .optional()
    .describe("One row per day (default) or landing page."),
  limit: limitSchema,
} as const;

export const getAnalyticsHistoryTool = {
  name: "get_analytics_history",
  config: {
    title: "Get Google Analytics history",
    description:
      "Organic sessions, engaged sessions and key events from the project's stored daily Google Analytics history. One row per day (by date) or per landing page (most sessions first). Uses no credits.",
    inputSchema: analyticsInput,
    outputSchema: rowsOutput(
      {
        key: z.string(),
        sessions: z.number(),
        engagedSessions: z.number(),
        keyEvents: z.number(),
      },
      { startDate: z.string(), endDate: z.string() },
    ),
    annotations: readOnly,
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof analyticsInput>>, context) => {
      const range = dateRange(args);
      return historyResponse(
        context,
        args.projectId,
        `Google Analytics, ${range.startDate} to ${range.endDate}:`,
        await HistoryReadRepository.analyticsTotals({
          projectId: args.projectId,
          ...range,
          groupBy: args.groupBy ?? "date",
          limit: args.limit ?? 1000,
        }),
        range,
      );
    },
  ),
};
