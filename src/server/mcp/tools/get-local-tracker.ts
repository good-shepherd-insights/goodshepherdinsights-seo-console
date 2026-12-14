import { z } from "zod";
import { LocalSeoService } from "@/server/features/local-seo/services/LocalSeoService";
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
  type McpTableColumn,
} from "@/server/mcp/table";

type Tracker = Awaited<ReturnType<typeof LocalSeoService.listTrackers>>[number];
type TrackerDetail = Awaited<ReturnType<typeof LocalSeoService.getTracker>>;
type ScanDetail = Awaited<ReturnType<typeof LocalSeoService.getScan>>;

const TRACKER_COLUMNS: McpTableColumn<Tracker>[] = [
  { header: "business", value: (row) => row.title },
  { header: "address", value: (row) => row.address },
  { header: "grid", value: (row) => `${row.gridSize}x${row.gridSize}` },
  { header: "spacing km", value: (row) => row.spacingKm },
  { header: "created", value: (row) => row.createdAt },
  { header: "trackerId", value: (row) => row.id },
];

type ScanRow = TrackerDetail["scans"][number] & { keyword: string | null };

const SCAN_COLUMNS: McpTableColumn<ScanRow>[] = [
  { header: "checked", value: (row) => row.completedAt ?? row.createdAt },
  { header: "keyword", value: (row) => row.keyword },
  { header: "status", value: (row) => row.status },
  {
    header: "points found",
    value: (row) =>
      row.summary ? `${row.summary.found}/${row.summary.completed}` : null,
  },
  {
    header: "top 3",
    value: (row) =>
      row.summary?.top3Percent == null ? null : `${row.summary.top3Percent}%`,
  },
  {
    header: "avg rank",
    value: (row) => row.summary?.averageRank,
    format: positionCell,
  },
  { header: "scanId", value: (row) => row.id },
];

type PointRow = ScanDetail["points"][number] & {
  topResult: string | null;
};

const POINT_COLUMNS: McpTableColumn<PointRow>[] = [
  { header: "row", value: (row) => row.row },
  { header: "col", value: (row) => row.col },
  { header: "status", value: (row) => row.status },
  { header: "rank", value: (row) => row.rank },
  { header: "results", value: (row) => row.resultsCount },
  { header: "#1 business", value: (row) => row.topResult },
];

const inputSchema = {
  projectId: projectIdSchema,
  trackerId: z
    .string()
    .uuid()
    .optional()
    .describe(
      "Local SEO tracker ID. If omitted, lists every tracked business in the project.",
    ),
  scanId: z
    .string()
    .uuid()
    .optional()
    .describe(
      "One keyword scan from a check (a scanId from this tool with trackerId). Returns that scan's grid: the rank at each point and the #1 business there.",
    ),
} as const;

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

export const getLocalTrackerTool = {
  name: "get_local_tracker",
  config: {
    title: "Get Local SEO tracker",
    description:
      "Read the project's saved Local SEO trackers: the businesses tracked on the Local SEO page and their Google Maps rank checks. Without trackerId, lists every tracked business (empty when none is tracked yet). With trackerId, returns the business, its keywords, its recent checks, and one row per keyword per check with how many grid points found the business, the share of points in the top 3, and the average rank. With scanId too, returns that scan's grid point by point. Reads stored results only: uses no credits and never starts a check. For a one-off grid around any business, use get_local_rank_grid.",
    inputSchema,
    outputSchema: z.looseObject({
      trackers: z.array(looseObjectOutputSchema).optional(),
      tracker: looseObjectOutputSchema.optional(),
      keywords: z.array(looseObjectOutputSchema).optional(),
      checks: z.array(looseObjectOutputSchema).optional(),
      scans: z.array(looseObjectOutputSchema).optional(),
      estimate: looseObjectOutputSchema.optional(),
      scan: looseObjectOutputSchema.optional(),
      points: z.array(looseObjectOutputSchema).optional(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    if (!args.trackerId) {
      const trackers = await LocalSeoService.listTrackers(args.projectId);
      return mcpResponse({
        text:
          trackers.length === 0
            ? "No tracked businesses yet. Add one from Local SEO → Add Business."
            : `Tracked businesses (${trackers.length}):\n${formatMcpTable(
                trackers,
                TRACKER_COLUMNS,
              )}`,
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/local-seo`,
        ),
        structuredContent: { trackers },
      });
    }

    const detail = await LocalSeoService.getTracker(
      args.projectId,
      args.trackerId,
    );
    const meta = buildProjectMeta(
      context,
      args.projectId,
      `/p/${args.projectId}/local-seo/${args.trackerId}`,
    );
    const keywordById = new Map(
      detail.keywords.map((keyword) => [keyword.id, keyword.keyword]),
    );

    if (args.scanId) {
      const { scan, points, results } = await LocalSeoService.getScan(
        args.projectId,
        args.scanId,
      );
      const topByPoint = new Map(
        results
          .filter((result) => result.rank === 1)
          .map((result) => [result.pointId, result.title]),
      );
      const rows = points.map((point) => ({
        ...point,
        topResult: topByPoint.get(point.id) ?? null,
      }));
      return mcpResponse({
        text: [
          `Scan ${scan.id} of ${detail.tracker.title} for "${keywordById.get(scan.keywordId) ?? scan.keywordId}" (${scan.status}, ${scan.completedAt ?? scan.createdAt}).`,
          rows.length === 0
            ? "No grid points saved for this scan yet."
            : formatMcpTable(rows, POINT_COLUMNS),
        ].join("\n"),
        meta,
        structuredContent: { scan, points: rows },
      });
    }

    const scans = detail.scans.map((scan) => ({
      ...scan,
      keyword: keywordById.get(scan.keywordId) ?? null,
    }));
    const { tracker, keywords, checks, estimate } = detail;
    return mcpResponse({
      text: [
        `${tracker.title}${tracker.address ? ` (${tracker.address})` : ""}: ${tracker.gridSize}x${tracker.gridSize} grid, ${tracker.spacingKm} km between points, trackerId ${tracker.id}.`,
        keywords.length === 0
          ? "No keywords yet. Add them on this business's Local SEO page."
          : `Keywords (${keywords.length}): ${keywords.map((keyword) => keyword.keyword).join(", ")}.`,
        `A new check would cost ${estimate.costCredits} credits (${estimate.searches} searches).`,
        scans.length === 0
          ? "No checks yet. Run one from this business's Local SEO page."
          : `Recent checks (${checks.length}), one row per keyword:\n${formatMcpTable(scans, SCAN_COLUMNS)}`,
      ].join("\n"),
      meta,
      structuredContent: { tracker, keywords, checks, scans, estimate },
    });
  }),
};
