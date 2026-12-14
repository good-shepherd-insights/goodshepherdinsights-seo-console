import { createServerFn } from "@tanstack/react-start";
import { CompetitorsService } from "@/server/features/competitors/CompetitorsService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { dashboardProjectInputSchema } from "@/types/schemas/dashboard";

// The Competitors page. Reads stored results only, so opening it never buys data.
export const getCompetitorComparison = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    CompetitorsService.getComparison({
      projectId: context.projectId,
      organizationId: context.organizationId,
      project: context.project,
    }),
  );
