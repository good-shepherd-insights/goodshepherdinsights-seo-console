import { z } from "zod";
import { suggestedAiTopicSchema } from "./aiPromptSuggestions";
import { PROSE_MAX_CHARS } from "./projectContext";

const domain = z.string().trim().min(1).max(255);
export const MAX_SUGGESTED_KEYWORDS = 15;
const WEBSITE_UNREADABLE_MESSAGE =
  "We couldn't read this website. Check the URL and try again.";

/** Why a website gave us nothing to read: what happened, then what to do. */
export const WEBSITE_READ_FAILURES = {
  not_found: {
    said: (host: string) => `We couldn't find ${host}.`,
    next: "Check the spelling of the address and try again.",
  },
  unreachable: {
    said: (host: string) => `We couldn't connect to ${host}.`,
    next: "Check that it opens in your browser, then try again.",
  },
  blocked: {
    said: (host: string) => `${host} turned our reader away.`,
    next: "Some sites block automated visits. Try again later, or describe your business instead.",
  },
  site_error: {
    said: (host: string) => `${host} answered with a server error.`,
    next: "The site may be down for a moment. Try again in a few minutes.",
  },
  page_missing: {
    said: (host: string) => `${host} has no page at that address.`,
    next: "Check the address, or enter the page your business is on.",
  },
  empty: {
    said: (host: string) => `We couldn't find any text on ${host}.`,
    next: "The site may build its pages with scripts we can't read. Describe your business instead.",
  },
} as const;
export type WebsiteReadFailure = keyof typeof WEBSITE_READ_FAILURES;

export const websiteReadFailureMessage = (
  failure: WebsiteReadFailure,
  host: string,
) =>
  `${WEBSITE_READ_FAILURES[failure].said(host)} ${WEBSITE_READ_FAILURES[failure].next}`;

// AI visibility setup matches these to tell users why its workflow failed.
export const isWebsiteUnreadableMessage = (message: string) =>
  message.includes(WEBSITE_UNREADABLE_MESSAGE) ||
  Object.values(WEBSITE_READ_FAILURES).some(({ next }) =>
    message.includes(next),
  );
const researchKeywordSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^\S+(?:\s+\S+){0,4}$/, "Keywords must contain five words or fewer.");
const websiteCompetitorSchema = z.object({
  name: z.string().trim().min(1).max(120),
  domain,
  notes: z.string().trim().min(1).max(500),
  sourceUrl: z.string().url(),
});
export const websiteResearchSchema = z.object({
  name: z.string().trim().min(1).max(120),
  domain,
  overview: z.string().trim().min(1).max(PROSE_MAX_CHARS),
  // Drafted from the website only when the project has none saved.
  positioning: z
    .string()
    .trim()
    .min(1)
    .max(PROSE_MAX_CHARS)
    .optional()
    .describe(
      "What makes us different from competitors, written as the business (We ...)",
    ),
  writingPreferences: z
    .string()
    .trim()
    .min(1)
    .max(PROSE_MAX_CHARS)
    .optional()
    .describe(
      "Our voice guide, written as the business (We write ...): tone, formality, words we use",
    ),
  competitors: z.array(websiteCompetitorSchema).max(5),
  preserveCompetitors: z.boolean(),
  // The first three topics seed tracking. All topic names and the suggested
  // keywords become Prompt Research keywords.
  suggestedTopics: z.array(suggestedAiTopicSchema).max(5),
  suggestedKeywords: z.array(researchKeywordSchema).max(MAX_SUGGESTED_KEYWORDS),
});
// The setup flows that research the website free of charge.
export const unbilledSetupFlowSchema = z.enum(["onboarding", "get_started"]);
export type UnbilledSetupFlow = z.infer<typeof unbilledSetupFlowSchema>;
export const researchProjectWebsiteSchema = z.object({
  projectId: z.string().uuid(),
  website: z.string().trim().min(1).max(2000),
  flow: unbilledSetupFlowSchema.optional(),
});
export const saveProjectWebsiteSetupSchema = websiteResearchSchema
  .omit({
    suggestedTopics: true,
    suggestedKeywords: true,
    preserveCompetitors: true,
  })
  .extend({
    projectId: z.string().uuid(),
    suggestedTopics: z.array(suggestedAiTopicSchema).max(5).optional(),
    suggestedKeywords: websiteResearchSchema.shape.suggestedKeywords.optional(),
    competitors: z
      .array(
        websiteCompetitorSchema.omit({ sourceUrl: true }).extend({
          notes: z.string().trim().max(500).default(""),
        }),
      )
      .max(100),
    // Only the AI visibility setup, where the person confirms the spend, starts the first check.
    runTracking: z.boolean().optional(),
  });
export type WebsiteResearch = z.infer<typeof websiteResearchSchema>;
export type SaveProjectWebsiteSetup = z.infer<
  typeof saveProjectWebsiteSetupSchema
>;
