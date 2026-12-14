import { DashboardSiteService } from "@/server/features/dashboard/services/DashboardSiteService";
import { createServerFn } from "@tanstack/react-start";
import { savedHandler } from "@/server/features/saved-results/savedResult";
import { GscService } from "@/server/features/gsc/services/GscService";
import { ActivationRepository } from "@/server/features/activation/repositories/ActivationRepository";
import { DashboardService } from "@/server/features/dashboard/services/DashboardService";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { DashboardSetupService } from "@/server/features/dashboard/services/DashboardSetupService";
import { OverviewCardOrderRepository } from "@/server/features/dashboard/repositories/OverviewCardOrderRepository";
import { requireProjectContext } from "@/serverFunctions/middleware";
import {
  dashboardProjectInputSchema,
  dashboardSetupProgressInputSchema,
  dashboardStepDismissalSchema,
  overviewCardOrderInputSchema,
} from "@/types/schemas/dashboard";

export const getOverviewCardOrder = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    OverviewCardOrderRepository.get(context.userId, context.projectId),
  );

export const saveOverviewCardOrder = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(overviewCardOrderInputSchema)
  .handler(async ({ context, data }) => {
    await OverviewCardOrderRepository.save(
      context.userId,
      context.projectId,
      data.order,
    );
    return { order: data.order };
  });

export const getDashboardActivation = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    DashboardService.getActivation({
      userId: context.userId,
      projectId: context.projectId,
      organizationId: context.organizationId,
      domain: context.project.domain,
    }),
  );

export const getDashboardOverview = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    DashboardService.getOverview({
      projectId: context.projectId,
      domain: context.project.domain,
    }),
  );

// The latest stored run of each research tool, for the Overview cards. Reads
// the database only, so opening the dashboard never runs a tool or uses credits.
export const getDashboardToolRuns = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    DashboardToolRunService.getLatestRuns(
      context.projectId,
      context.project.domain,
    ),
  );

// The latest finished Local SEO check, for its Overview card. Stored results
// only: no new check runs.
export const getDashboardLocalSeo = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    DashboardToolRunService.getLatestLocalSeo(context.projectId),
  );

// Hides only the optional GA4 pitch on this project's dashboard. The
// integration remains available in Project Settings and a later connection
// makes the dashboard card visible again.
export const dismissDashboardGa4Card = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(async ({ context }) => {
    await ActivationRepository.markGa4CardDismissed(context.projectId);
    return { ok: true as const };
  });

// Skips or restores a setup step for this person on every project in the
// workspace.
export const setDashboardStepDismissed = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardStepDismissalSchema)
  .handler(async ({ context, data }) => {
    await DashboardService.setStepDismissed({
      userId: context.userId,
      organizationId: context.organizationId,
      projectId: context.projectId,
      step: data.step,
      dismissed: data.dismissed,
    });
    return { ok: true };
  });

export const getDashboardEmergingQueries = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(
    savedHandler(
      "dashboard_gsc_emerging",
      ({ context }) =>
        DashboardSiteService.getEmergingQueries(
          context.projectId,
          context.organizationId,
        ),
      (result) => !result.stale && result.value.connected,
      GscService.getSiteUrl,
    ),
  );

// The Get started page for this person and project. Stored results only:
// nothing runs and nothing is charged.
export const getDashboardSetup = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardProjectInputSchema)
  .handler(({ context }) =>
    DashboardSetupService.getSetup({
      userId: context.userId,
      projectId: context.projectId,
      domain: context.project.domain,
    }),
  );

// Keeps the step this person is on, so Get started reopens there.
export const saveDashboardSetupProgress = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(dashboardSetupProgressInputSchema)
  .handler(async ({ context, data }) => {
    await DashboardSetupService.saveProgress({
      userId: context.userId,
      projectId: context.projectId,
      step: data.step,
      skipped: data.skipped,
    });
    return { ok: true as const };
  });
