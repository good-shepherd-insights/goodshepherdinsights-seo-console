import { PRODUCT_NAME } from "@/shared/branding";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BlockReportService } from "@/server/features/reports/services/BlockReportService";
import { ReportTemplateService } from "@/server/features/reports/services/ReportTemplateService";
import { AppError } from "@/server/lib/errors";
import { requireProjectContext } from "@/serverFunctions/middleware";

// Report templates for the app. The `projectId` field in each validator is what
// triggers project authorization (ADR 0001); the service never authorizes.

const projectScopeSchema = z.object({ projectId: z.string().min(1) });

// Shape only; the service owns the caps and the refusal copy.
const saveSchema = z.object({
  projectId: z.string().min(1),
  templateId: z.string().min(1).optional(),
  name: z.string().min(1),
  description: z.string().min(1),
  instructions: z.string().min(1).optional(),
  // The ordered block list; the service validates it.
  blocks: z.array(z.unknown()).optional(),
  branding: z.enum(["waypoint", "client"]).optional(),
  schedule: z.enum(["manual", "monthly"]).optional(),
});

const templateRefSchema = z.object({
  projectId: z.string().min(1),
  templateId: z.string().min(1),
});

export const listReportTemplates = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopeSchema)
  .handler(async ({ context }) =>
    ReportTemplateService.listReportTemplates(context.projectId),
  );

export const saveReportTemplate = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(saveSchema)
  .handler(async ({ data, context }) => {
    try {
      const { templateId, created } =
        await ReportTemplateService.saveReportTemplate({
          projectId: context.projectId,
          templateId: data.templateId,
          name: data.name,
          description: data.description,
          instructions: data.instructions,
          blocks: data.blocks,
          branding: data.branding,
          schedule: data.schedule,
          // The client label for a template made in the app, not through MCP.
          createdBy: `${PRODUCT_NAME} app`,
          createdByUserId: context.userId,
        });
      return { ok: true as const, templateId, created };
    } catch (error) {
      // A refusal (duplicate name, the cap) is the answer the form shows, and
      // thrown errors reach the client stripped to their code.
      if (error instanceof AppError && error.code === "VALIDATION_ERROR") {
        return { ok: false as const, message: error.message };
      }
      throw error;
    }
  });

export const deleteReportTemplate = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(templateRefSchema)
  .handler(async ({ data, context }) => {
    await ReportTemplateService.deleteReportTemplate(
      context.projectId,
      data.templateId,
    );
    return { templateId: data.templateId };
  });

/** Adds the starter Monthly ranking report, or opens it when it's there. */
export const addStarterReportTemplate = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopeSchema)
  .handler(async ({ context }) =>
    ReportTemplateService.addStarterTemplate({
      projectId: context.projectId,
      createdBy: `${PRODUCT_NAME} app`,
      createdByUserId: context.userId,
    }),
  );

const previewSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().max(200).optional(),
  blocks: z.array(z.unknown()).max(200),
  selected: z.string().max(40).optional(),
  branding: z.enum(["waypoint", "client"]).optional(),
});

/** The editor's live Letter preview of unsaved blocks. Free: stored data only. */
export const previewBlockReport = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(previewSchema)
  .handler(async ({ data, context }) => {
    try {
      const preview = await BlockReportService.previewHtml({
        projectId: context.projectId,
        organizationId: context.organizationId,
        blocks: data.blocks,
        title: data.title,
        selected: data.selected,
        branding: data.branding,
      });
      return { ok: true as const, ...preview };
    } catch (error) {
      if (error instanceof AppError && error.code === "VALIDATION_ERROR") {
        return { ok: false as const, message: error.message };
      }
      throw error;
    }
  });

/** Makes a report from a template without SAM's words. Free: stored data only. */
export const makeBlockReport = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    templateRefSchema.extend({ title: z.string().max(200).optional() }),
  )
  .handler(async ({ data, context }) => {
    try {
      const made = await BlockReportService.makeReport({
        projectId: context.projectId,
        organizationId: context.organizationId,
        templateId: data.templateId,
        title: data.title,
        texts: [],
        createdBy: `${PRODUCT_NAME} app`,
        createdByUserId: context.userId,
      });
      return { ok: true as const, reportId: made.reportId, title: made.title };
    } catch (error) {
      if (error instanceof AppError && error.code === "VALIDATION_ERROR") {
        return { ok: false as const, message: error.message };
      }
      throw error;
    }
  });
