import { z } from "zod";

export const dashboardProjectInputSchema = z.object({
  projectId: z.string().min(1),
});

export const dashboardSetupStepSchema = z.enum([
  "competitor",
  "keywords",
  "audit",
  "mcp",
  "skills",
  "team",
  "project",
]);
export type DashboardSetupStep = z.infer<typeof dashboardSetupStepSchema>;
// Steps that complete when the workspace first runs that research, from the
// app or an agent.
export type DashboardResearchStep = Extract<
  DashboardSetupStep,
  "competitor" | "keywords"
>;
export const dashboardStepDismissalSchema = dashboardProjectInputSchema.extend({
  step: dashboardSetupStepSchema,
  dismissed: z.boolean(),
});

export const overviewCardIdSchema = z.enum([
  "keywordResearch",
  "domainOverview",
  "competitors",
  "rankTracking",
  "localSeo",
  "backlinks",
  "audit",
  "gsc",
  "ga4",
  "newQueries",
  "savedKeywords",
]);
export type OverviewCardId = z.infer<typeof overviewCardIdSchema>;
export const overviewCardOrderInputSchema = dashboardProjectInputSchema.extend({
  order: z
    .array(overviewCardIdSchema)
    .length(overviewCardIdSchema.options.length)
    .refine((order) => new Set(order).size === order.length, {
      message: "Each overview card must appear exactly once.",
    }),
});

const dashboardSiteTabSchema = z.enum(["overview", "keywords", "backlinks"]);
export const dashboardSearchSchema = z.object({
  tab: dashboardSiteTabSchema.optional().catch(undefined),
});

// The Get started page's steps, in order. Each fills one or more Overview cards.
export const dashboardSetupStepIdSchema = z.enum([
  "website",
  "business",
  "gsc",
  "ga4",
  "audit",
  "keywords",
  "rank_tracking",
  "local_seo",
  "backlinks",
  "competitors",
  "agent",
]);
export type DashboardSetupStepId = z.infer<typeof dashboardSetupStepIdSchema>;
export const dashboardSetupProgressInputSchema =
  dashboardProjectInputSchema.extend({
    step: dashboardSetupStepIdSchema,
    // The step being left unfinished, which then shows as skipped.
    skipped: dashboardSetupStepIdSchema.optional(),
  });
