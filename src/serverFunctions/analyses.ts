import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AnalysisService } from "@/server/features/analyses/AnalysisService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { analysisIdSchema } from "@/shared/analyses";

// Ready-made analyses. Running one reads only the project's saved Google
// history, so it is free; the app calls it only on Read now.

const projectSchema = z.object({ projectId: z.string().min(1) });
const analysisSchema = projectSchema.extend({ analysisId: analysisIdSchema });

export const runAnalysis = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(analysisSchema)
  .handler(({ context, data }) =>
    AnalysisService.run(context.projectId, data.analysisId),
  );

export const listDashboardAnalyses = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema)
  .handler(({ context }) =>
    AnalysisService.listCards(context.userId, context.projectId),
  );

export const addDashboardAnalysis = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(analysisSchema)
  .handler(async ({ context, data }) => {
    await AnalysisService.addCard(
      context.userId,
      context.projectId,
      data.analysisId,
    );
    return { analysisId: data.analysisId };
  });

export const removeDashboardAnalysis = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(analysisSchema)
  .handler(async ({ context, data }) => {
    await AnalysisService.removeCard(
      context.userId,
      context.projectId,
      data.analysisId,
    );
    return { analysisId: data.analysisId };
  });
