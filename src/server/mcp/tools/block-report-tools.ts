import { z } from "zod";
import { BlockReportService } from "@/server/features/reports/services/BlockReportService";
import { captureServerEvent } from "@/server/lib/posthog";
import { runAfterResponse } from "@/server/lib/background";
import { DEFAULT_CLIENT_LABEL } from "@/server/mcp/client-label";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { buildDashboardUrl } from "@/server/mcp/urls";
import {
  CHART_FORMS,
  CHART_METRICS,
  REPORT_BLOCK_GROUPS,
  REPORT_BLOCKS,
} from "@/shared/report-blocks";

// Block reports: a template's blocks filled from the project's stored data.
// All three tools are free; none fetches from a paid source.

// ------------------------------------------------- list_report_blocks

const listInputSchema = { projectId: projectIdSchema } as const;

export const listReportBlocksTool = {
  name: "list_report_blocks",
  config: {
    title: "List report blocks",
    description:
      "The report block catalog: every block type a report template can hold, grouped as on the Report blocks sheets, with where its data comes from, its settings, and whether SAM writes its words. Also the chart metrics and forms. Read it before save_report_template. Uses no credits.",
    inputSchema: listInputSchema,
    outputSchema: z.looseObject({
      blocks: z.array(looseObjectOutputSchema),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof listInputSchema>>, context) => {
      const entries = Object.entries(REPORT_BLOCKS);
      const lines = REPORT_BLOCK_GROUPS.flatMap((group) => {
        const inGroup = entries.filter(([, def]) => def.group === group);
        if (inGroup.length === 0) return [];
        return [
          `## ${group}`,
          ...inGroup.map(([type, def]) => {
            const parts = [
              `${type}: ${def.label}. ${def.hint}.`,
              "source" in def && def.source ? `data: ${def.source}` : "",
              "sam" in def && def.sam ? `SAM writes: ${def.sam}` : "",
              "settings" in def && def.settings.length
                ? `settings: ${def.settings.join(", ")}`
                : "",
            ].filter(Boolean);
            return `- ${parts.join(" · ")}`;
          }),
          "",
        ];
      });
      const charts = [
        "## Chart metrics (block type chart, options.metric; options.chart picks the form)",
        ...Object.entries(CHART_METRICS).map(
          ([metric, def]) =>
            `- ${metric}: ${def.label} · forms: ${def.forms.join(", ")}`,
        ),
        `Forms: ${Object.keys(CHART_FORMS).join(", ")}.`,
      ];
      return mcpResponse({
        text: [...lines, ...charts].join("\n"),
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/reports/templates`,
        ),
        structuredContent: {
          blocks: entries.map(([type, def]) => ({
            type,
            label: def.label,
            group: def.group,
            source: "source" in def ? def.source : null,
            sam: "sam" in def ? def.sam : null,
            settings: "settings" in def ? def.settings : [],
          })),
        },
      });
    },
  ),
};

// ------------------------------------------------- get_block_report_data

const dataInputSchema = {
  projectId: projectIdSchema,
  templateId: z
    .string()
    .min(1)
    .describe("Template id from list_report_templates."),
} as const;

export const getBlockReportDataTool = {
  name: "get_block_report_data",
  config: {
    title: "Get block report data",
    description:
      "Read everything needed to make a report from a block template: each block's state (ready, stale, empty or not connected, with why), the facts (numbers in plain words) the report shows, and the text slots to fill. Write the slots only from these facts, then call make_block_report. Uses no credits.",
    inputSchema: dataInputSchema,
    outputSchema: z.looseObject({
      templateId: z.string(),
      blocks: z.array(looseObjectOutputSchema),
      facts: z.array(z.string()),
      slots: z.array(looseObjectOutputSchema),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof dataInputSchema>>, context) => {
      const data = await BlockReportService.getReportData({
        projectId: args.projectId,
        organizationId: context.auth.organizationId,
        templateId: args.templateId,
      });
      const missing = data.blocks.filter(
        (b) => b.state === "empty" || b.state === "not_connected",
      );
      const text = [
        `Template "${data.name}" for ${data.brandName}.`,
        "",
        "Facts (use only these numbers):",
        ...data.facts.map((fact) => `- ${fact}`),
        "",
        "Text slots to fill (blockId · what to write · prompt):",
        ...data.slots.map(
          (slot) =>
            `- ${slot.blockId} · ${slot.write} · ${slot.title}${slot.prompt ? ` · ${slot.prompt}` : ""}`,
        ),
        ...(missing.length
          ? [
              "",
              "Left out (no data):",
              ...missing.map(
                (b) => `- ${b.blockId} ${b.title}: ${b.missing ?? b.state}`,
              ),
            ]
          : []),
        "",
        'Then call make_block_report with texts: [{ blockId, text } | { blockId, items } | { blockId, recommendations: [{ priority: "fix"|"next"|"later", title, why, who? }] }].',
      ].join("\n");
      return mcpResponse({
        text,
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/reports/templates`,
        ),
        structuredContent: data,
      });
    },
  ),
};

// ------------------------------------------------- make_block_report

const makeInputSchema = {
  projectId: projectIdSchema,
  templateId: z
    .string()
    .min(1)
    .describe("Template id from list_report_templates."),
  title: z
    .string()
    .min(1)
    .max(200)
    .optional()
    .describe('The report title. Omit for "<template name>, <Month Year>".'),
  summary: z
    .string()
    .max(500)
    .optional()
    .describe(
      "One line for the Reports list. Omit to use the summary slot's first words.",
    ),
  reportId: z
    .string()
    .min(1)
    .optional()
    .describe("Pass to replace an existing report in place."),
  texts: z
    .array(
      z.object({
        blockId: z.string().min(1),
        text: z.string().optional(),
        items: z.array(z.string()).optional(),
        recommendations: z
          .array(
            z.object({
              priority: z.enum(["fix", "next", "later"]),
              title: z.string(),
              why: z.string(),
              who: z.string().optional(),
            }),
          )
          .optional(),
      }),
    )
    .max(40)
    .describe(
      "Words for the template's text slots, by blockId, from get_block_report_data. Plain sentences, no markup. Every number must be one of the facts.",
    ),
} as const;

export const makeBlockReportTool = {
  name: "make_block_report",
  config: {
    title: "Make block report",
    description:
      "Make and save a report from a block template: the server draws every block from the project's stored data in the Waypoint report layout (Letter pages, PDF and share link from the Reports page), and puts your words in the text slots. Numbers not in the facts are refused. Blocks with no data are left out. Uses no credits.",
    inputSchema: makeInputSchema,
    outputSchema: z.looseObject({
      reportId: z.string(),
      title: z.string(),
      created: z.boolean(),
      url: z.string(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: true,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof makeInputSchema>>, context) => {
      const made = await BlockReportService.makeReport({
        projectId: args.projectId,
        organizationId: context.auth.organizationId,
        templateId: args.templateId,
        title: args.title,
        summary: args.summary,
        reportId: args.reportId,
        texts: args.texts,
        createdBy: context.auth.clientLabel ?? DEFAULT_CLIENT_LABEL,
        createdByUserId: context.auth.userId,
      });
      const path = `/p/${args.projectId}/reports/${made.reportId}`;
      const url = buildDashboardUrl(context.baseUrl, path);
      await runAfterResponse(
        captureServerEvent({
          distinctId: context.auth.userId,
          event: "report:saved",
          organizationId: context.auth.organizationId,
          properties: {
            project_id: args.projectId,
            is_update: !made.created,
            source: "mcp",
            skill: "block-report",
          },
        }),
      );
      return mcpResponse({
        text: `${made.created ? "Made" : "Updated"} report "${made.title}" (id ${made.reportId}). Open it at ${url}.${made.left_out.length ? ` Left out for lack of data: ${made.left_out.map((b) => b.title).join(", ")}.` : ""}`,
        meta: buildProjectMeta(context, args.projectId, path),
        structuredContent: {
          reportId: made.reportId,
          title: made.title,
          created: made.created,
          url,
        },
      });
    },
  ),
};
