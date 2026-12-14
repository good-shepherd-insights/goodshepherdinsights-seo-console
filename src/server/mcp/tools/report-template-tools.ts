import { z } from "zod";
import { ReportTemplateService } from "@/server/features/reports/services/ReportTemplateService";
import { captureServerEvent } from "@/server/lib/posthog";
import { runAfterResponse } from "@/server/lib/background";
import { DEFAULT_CLIENT_LABEL } from "@/server/mcp/client-label";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse, truncatePreview } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { buildDashboardUrl } from "@/server/mcp/urls";
import {
  REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS,
  REPORT_TEMPLATE_MAX_NAME_CHARS,
} from "@/types/schemas/report-templates";

// Report-template tools are free (they touch only the app DB), all
// wrapped in withMcpProjectAuth, and all scoped to the authorized project — a
// template id from another project never resolves.

const templatesPath = (projectId: string) =>
  `/p/${projectId}/reports/templates`;

// ------------------------------------------------- list_report_templates

const listInputSchema = { projectId: projectIdSchema } as const;

const listOutputSchema = z.looseObject({
  templates: z.array(looseObjectOutputSchema),
  remaining: z.number(),
  ...optionalMetaOutputSchema,
});

export const listReportTemplatesTool = {
  name: "list_report_templates",
  config: {
    title: "List report templates",
    description:
      "List a project's report templates. A template is an ordered list of report blocks (data blocks, charts, text slots, layout). Make a report from one with get_block_report_data then make_block_report; edit one with save_report_template. Uses no credits.",
    inputSchema: listInputSchema,
    outputSchema: listOutputSchema,
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof listInputSchema>>, context) => {
      const { templates, remaining } =
        await ReportTemplateService.listReportTemplates(args.projectId);

      const blocks = templates.map((template) =>
        [
          `${template.id}  ${template.name}`,
          `  ${template.description}`,
          "",
          "Blocks, in page order (id, type, title):",
          ...template.blocks.map(
            (block) =>
              `  ${block.id}  ${block.type}${block.title ? `  "${block.title}"` : ""}`,
          ),
        ].join("\n"),
      );

      return mcpResponse({
        text:
          templates.length > 0
            ? blocks.join("\n\n---\n\n")
            : "This project has no report templates. Reports use the running skill's own format.",
        meta: buildProjectMeta(
          context,
          args.projectId,
          templatesPath(args.projectId),
        ),
        structuredContent: {
          templates: templates.map((template) => ({
            id: template.id,
            name: template.name,
            description: template.description,
            blocks: template.blocks.map((block) => ({
              id: block.id,
              type: block.type,
              title: block.title ?? null,
            })),
            instructionsPreview: truncatePreview(template.instructions),
            updatedAt: template.updatedAt,
          })),
          remaining,
        },
      });
    },
  ),
};

// ------------------------------------------------- save_report_template

const saveInputSchema = {
  projectId: projectIdSchema,
  templateId: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Omit to create a new template. Pass an id from list_report_templates to replace that template's name, description and instructions in place.",
    ),
  name: z
    .string()
    .min(1)
    .describe(
      `What the user will ask for by name, e.g. "Client-ready audit summary". Max ${REPORT_TEMPLATE_MAX_NAME_CHARS} characters.`,
    ),
  description: z
    .string()
    .min(1)
    .describe(
      `One line saying when to use this template. Agents read this to decide whether it applies, so name the occasion, not the format. Max ${REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS} characters.`,
    ),
  blocks: z
    .array(z.record(z.string(), z.unknown()))
    .min(1)
    .max(40)
    .describe(
      "The template's blocks in page order. Each is { id, type, title?, subtitle?, text?, items?, terms?, prompt?, options?, children? }: id is short and unique (letters, digits, - or _), type is one of list_report_blocks' types, prompt tells SAM what to write in a text block, and options holds that block's settings from list_report_blocks (run, compare, device, tiles, competitors, limit, keyword, chart, metric, columns). columns and grid blocks hold their blocks in children. Header, title and footer are added for you.",
    ),
  instructions: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Optional extra words for the writer: audience and tone. The block order is the outline.",
    ),
} as const;

const saveOutputSchema = z.looseObject({
  templateId: z.string(),
  name: z.string(),
  created: z.boolean(),
  url: z.string(),
  ...optionalMetaOutputSchema,
});

export const saveReportTemplateTool = {
  name: "save_report_template",
  config: {
    title: "Save report template",
    description:
      "Save a report template: an ordered list of report blocks. Call list_report_blocks for the block types and their settings, and list_report_templates first to pass the matching templateId when editing rather than creating a near-duplicate; a name already used in the project is refused. Save only when the user asks for a template or agrees to one. Uses no credits.",
    inputSchema: saveInputSchema,
    outputSchema: saveOutputSchema,
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      // A save with a templateId overwrites the stored brief.
      destructiveHint: true,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof saveInputSchema>>, context) => {
      const { templateId, name, created } =
        await ReportTemplateService.saveReportTemplate({
          projectId: args.projectId,
          templateId: args.templateId,
          name: args.name,
          description: args.description,
          instructions: args.instructions,
          blocks: args.blocks,
          createdBy: context.auth.clientLabel ?? DEFAULT_CLIENT_LABEL,
          createdByUserId: context.auth.userId,
        });

      const path = templatesPath(args.projectId);
      const url = buildDashboardUrl(context.baseUrl, path);

      await runAfterResponse(
        captureServerEvent({
          distinctId: context.auth.userId,
          event: "report_template:saved",
          organizationId: context.auth.organizationId,
          properties: {
            project_id: args.projectId,
            is_update: !created,
            source: "mcp",
          },
        }),
      );

      return mcpResponse({
        text: `${created ? "Saved" : "Updated"} report template "${name}" (id ${templateId}) in this project. Make a report from it with get_block_report_data and make_block_report (templateId "${templateId}"). Manage templates at ${url}.`,
        meta: buildProjectMeta(context, args.projectId, path),
        structuredContent: { templateId, name, created, url },
      });
    },
  ),
};

const deleteInputSchema = {
  projectId: projectIdSchema,
  templateId: z
    .string()
    .min(1)
    .describe("Template id from list_report_templates."),
} as const;

export const deleteReportTemplateTool = {
  name: "delete_report_template",
  config: {
    title: "Delete report template",
    description:
      "Permanently delete one reusable report template from a project. Existing saved reports are kept. Uses no credits. Call list_report_templates to find its templateId.",
    inputSchema: deleteInputSchema,
    outputSchema: z.looseObject({
      templateId: z.string(),
      deleted: z.literal(true),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: true,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof deleteInputSchema>>, context) => {
      await ReportTemplateService.deleteReportTemplate(
        args.projectId,
        args.templateId,
      );
      return mcpResponse({
        text: `Deleted report template ${args.templateId}. Existing reports are kept.`,
        meta: buildProjectMeta(
          context,
          args.projectId,
          templatesPath(args.projectId),
        ),
        structuredContent: {
          templateId: args.templateId,
          deleted: true as const,
        },
      });
    },
  ),
};
