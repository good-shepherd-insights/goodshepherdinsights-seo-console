import { z } from "zod";
import {
  saveNewActionPlan,
  syncActionPlanReport,
} from "@/server/features/action-plan/actionPlanShare";
import { saveSiteAuditReport } from "@/server/features/audit/services/siteAuditReportSave";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";

// The app's own reports, built from data the project already has: the Action
// plan and a Site audit report. Both write (a saved plan, a saved report), so
// neither is read-only, but neither buys data: nothing here is billed.

const planInput = { projectId: projectIdSchema } as const;

export const buildActionPlanTool = {
  name: "build_action_plan",
  config: {
    title: "Build or refresh the action plan",
    description:
      "Build the project's Action plan again from its current answers and saved tool results (Context, goals, site audit, Search Console, local, backlinks, AI visibility, Analytics) and save it, as Update plan does on the Action plan page. Its shared link, if any, then shows the new plan. Uses no credits: it reads stored data and Search Console only. Read the result with get_action_plan.",
    inputSchema: planInput,
    outputSchema: z.looseObject({
      savedAt: z.string(),
      steps: z.number(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof planInput>>, context) => {
      const plan = await saveNewActionPlan({
        project: context.project,
        organizationId: context.auth.organizationId,
      });
      await syncActionPlanReport({
        projectId: args.projectId,
        organizationId: context.auth.organizationId,
        userId: context.auth.userId,
        plan,
        create: false,
      });
      return mcpResponse({
        text: `Action plan saved for ${plan.business.name} with ${plan.steps.length} steps. Read it with get_action_plan.`,
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/reports/action-plan`,
        ),
        structuredContent: { savedAt: plan.savedAt, steps: plan.steps.length },
      });
    },
  ),
};

const auditInput = {
  projectId: projectIdSchema,
  auditId: z
    .string()
    .min(1)
    .describe(
      "Exact audit ID from list_site_audits. Required; never defaults to the latest audit.",
    ),
} as const;

export const saveSiteAuditReportTool = {
  name: "save_site_audit_report",
  config: {
    title: "Save a site audit report",
    description:
      "Save a finished site audit's Site audit report to the project's Reports page: overview, issues, speed, changes since the last audit, every page and the issue log, built from the audit's stored results. Saving the same audit again updates its report. Uses no credits. Share it with set_report_sharing.",
    inputSchema: auditInput,
    outputSchema: z.looseObject({
      reportId: z.string(),
      title: z.string(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof auditInput>>, context) => {
      const report = await saveSiteAuditReport({
        projectId: args.projectId,
        organizationId: context.auth.organizationId,
        userId: context.auth.userId,
        auditId: args.auditId,
        businessName: context.project.name,
      });
      return mcpResponse({
        text: `Saved "${report.title}" to the Reports page (report ${report.id}).`,
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/reports/${report.id}`,
        ),
        structuredContent: { reportId: report.id, title: report.title },
      });
    },
  ),
};
