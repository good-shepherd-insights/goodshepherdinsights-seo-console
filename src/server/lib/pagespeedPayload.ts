import { z } from "zod";
import { serviceUnavailable } from "@/shared/errors";
import { AppError } from "@/server/lib/errors";
import {
  buildStoredLighthouseIssues,
  buildStoredLighthouseMetrics,
  type RawLighthouseAudit,
  type RawLighthouseCategory,
  type RealVisitorTimings,
  scoreToPercent,
  type StoredLighthousePayload,
  storedLighthousePayloadSchema,
} from "@/server/lib/lighthouseStoredPayload";

type LighthouseStrategy = "mobile" | "desktop";

const lighthouseResponseSchema = z.object({
  requestedUrl: z.string().optional(),
  finalUrl: z.string().optional(),
  lighthouseVersion: z.string().optional(),
  // Only the key map is copied here, so the multi-MB category/audit bodies stay
  // as the provider's own objects. Deep-parsing them cloned the whole report a
  // second time and pushed the audit worker over its memory limit.
  categories: z
    .record(z.string(), z.custom<RawLighthouseCategory>())
    .optional(),
  audits: z.record(z.string(), z.custom<RawLighthouseAudit>()).optional(),
});

const fieldMetricSchema = z
  .object({ percentile: z.number() })
  .optional()
  .catch(undefined);

// Chrome's real-visitor data for the page or its whole site. Google leaves out
// `metrics` when too few people visited.
const loadingExperienceSchema = z
  .object({
    metrics: z
      .object({
        LARGEST_CONTENTFUL_PAINT_MS: fieldMetricSchema,
        INTERACTION_TO_NEXT_PAINT: fieldMetricSchema,
        CUMULATIVE_LAYOUT_SHIFT_SCORE: fieldMetricSchema,
      })
      .optional(),
  })
  .optional()
  .catch(undefined);

// A PageSpeed Insights v5 answer: its report is `lighthouseResult`.
const pagespeedResponseSchema = z.object({
  lighthouseResult: lighthouseResponseSchema.optional(),
  loadingExperience: loadingExperienceSchema,
  originLoadingExperience: loadingExperienceSchema,
});

function realVisitorTimings(
  experience: z.infer<typeof loadingExperienceSchema>,
): RealVisitorTimings | null {
  const metrics = experience?.metrics;
  if (!metrics) return null;
  const timings = {
    lcpMs: metrics.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
    inpMs: metrics.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    // PageSpeed Insights reports layout shift times 100 (11 is rated
    // AVERAGE, 9 FAST: the 0.1 line).
    cls:
      metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE == null
        ? null
        : metrics.CUMULATIVE_LAYOUT_SHIFT_SCORE.percentile / 100,
  };
  return Object.values(timings).every((value) => value === null)
    ? null
    : timings;
}

export function parsePagespeedPayload(
  payload: unknown,
  input: { url: string; strategy: LighthouseStrategy },
): StoredLighthousePayload {
  // Only the envelope scalars are validated up front. The report is reduced
  // straight into the compact stored payload, which is then validated in full
  // below — the same fields the old whole-report schema checked, at kilobyte
  // size instead of multi-megabyte.
  const parsed = pagespeedResponseSchema.safeParse(payload);
  const result = parsed.success ? parsed.data.lighthouseResult : undefined;
  if (!result) {
    throw new AppError(serviceUnavailable.code, serviceUnavailable.message);
  }

  const fetchedAt = new Date().toISOString();
  const categories = result.categories ?? {};
  const audits = result.audits ?? {};
  const issueReport = buildStoredLighthouseIssues({ audits, categories });
  const metrics = buildStoredLighthouseMetrics({ audits });
  const storedPayload: StoredLighthousePayload = {
    version: 2,
    source: "pagespeed-insights",
    hasIssueDetails: issueReport.hasIssueDetails,
    metadata: {
      requestedUrl: result.requestedUrl ?? input.url,
      finalUrl: result.finalUrl ?? input.url,
      strategy: input.strategy,
      fetchedAt,
      lighthouseVersion: result.lighthouseVersion ?? null,
      taskId: null,
      cost: null,
    },
    scores: {
      performance: scoreToPercent(categories.performance?.score),
      accessibility: scoreToPercent(categories.accessibility?.score),
      "best-practices": scoreToPercent(categories["best-practices"]?.score),
      seo: scoreToPercent(categories.seo?.score),
    },
    metrics,
    issues: issueReport.issues,
    realVisitors: {
      page: realVisitorTimings(parsed.data?.loadingExperience),
      origin: realVisitorTimings(parsed.data?.originLoadingExperience),
    },
  };

  const allScoresMissing = Object.values(storedPayload.scores).every(
    (score) => score == null,
  );
  if (allScoresMissing) {
    throw new AppError(serviceUnavailable.code, serviceUnavailable.message);
  }

  // Without this, an off-spec provider field (a numeric audit title, say) would
  // be stored and then fail to parse on read, silently blanking the page's
  // whole Lighthouse view instead of failing the check.
  const validated = storedLighthousePayloadSchema.safeParse(storedPayload);
  if (!validated.success) {
    throw new AppError(serviceUnavailable.code, serviceUnavailable.message);
  }

  return storedPayload;
}
