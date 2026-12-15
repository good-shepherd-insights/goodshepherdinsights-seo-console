import { z } from "zod";
import { DASHBOARD_URL } from "@/shared/branding";
/** Better Auth provider ID for the dedicated Google Analytics grant. */
export const GA4_OAUTH_PROVIDER_ID = "google-analytics";

export const GA4_DATA_SCOPE =
  "https://www.googleapis.com/auth/analytics.readonly";

export const GA4_OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  GA4_DATA_SCOPE,
] as const;

export const GA4_SELF_HOSTED_SETUP_DOCS_URL = `${DASHBOARD_URL}/support`;

/**
 * What the Visitors page's "Build a report" can count, as GA4 Data API metric
 * names: visitors, visits, engaged visits, key events, page views.
 */
export const GA4_BUILDER_METRICS = [
  "totalUsers",
  "sessions",
  "engagedSessions",
  "keyEvents",
  "screenPageViews",
] as const;

/**
 * How it can split them, as GA4 dimension names. Pages use pagePath, not the
 * landing page: page views and key events then count on the page where they
 * happened, and query strings (ad click IDs, UTM tags) don't split one page
 * into many rows. A visit that saw several pages counts on each of them.
 */
export const GA4_BUILDER_SPLITS = [
  "date",
  "pagePath",
  "sessionDefaultChannelGroup",
  "deviceCategory",
  "city",
] as const;

export const GA4_BUILDER_DAYS = [7, 28, 90] as const;

export const ga4BuilderReportSchema = z.object({
  metrics: z
    .array(z.enum(GA4_BUILDER_METRICS))
    .min(1)
    .max(GA4_BUILDER_METRICS.length)
    .refine((metrics) => new Set(metrics).size === metrics.length, {
      message: "Each metric can be picked once.",
    }),
  splitBy: z.enum(GA4_BUILDER_SPLITS),
  days: z.literal(GA4_BUILDER_DAYS),
});
export type Ga4BuilderReport = z.infer<typeof ga4BuilderReportSchema>;
