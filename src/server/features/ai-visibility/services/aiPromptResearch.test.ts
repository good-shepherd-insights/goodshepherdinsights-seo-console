import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));

const {
  assertPaidPlan,
  mentionsSearch,
  mentionsCost,
  generateText,
  reserve,
  finalize,
  isHosted,
  getCached,
  getTracker,
  listResearchKeywords,
  replaceResearchKeywords,
} = vi.hoisted(() => ({
  assertPaidPlan: vi.fn(),
  mentionsSearch: vi.fn<(request: unknown) => Promise<unknown>>(),
  mentionsCost: vi.fn<() => number>(),
  generateText: vi.fn(),
  reserve: vi.fn(),
  finalize: vi.fn(),
  isHosted: vi.fn(),
  getCached: vi.fn(),
  getTracker: vi.fn(),
  listResearchKeywords: vi.fn(),
  replaceResearchKeywords: vi.fn(),
}));

vi.mock("ai", () => ({
  generateText,
  Output: { object: (value: unknown) => value },
}));
vi.mock("@/server/lib/openrouter", () => ({
  buildChatAgentModel: vi.fn(),
  requireOpenRouterAccess: async () => ({ apiKey: "key" }),
}));
vi.mock("@/server/lib/chatAgent", () => ({
  requireOpenRouterCostUsd: () => 0.003,
}));
vi.mock("@/server/lib/runtime-env", () => ({
  getRequiredEnvValue: async () => "key",
  getOptionalEnvValue: vi.fn(),
  isHostedServerAuthMode: isHosted,
}));
vi.mock("@/server/billing/charge/holds", () => ({
  holdQuote: reserve,
  finalizeHold: finalize,
}));
vi.mock("@/server/lib/posthog", () => ({ captureServerEvent: vi.fn() }));
vi.mock("@/server/lib/dataforseo", () => ({
  CHATGPT_LANGUAGE_CODE: "en",
  CHATGPT_LOCATION_CODE: 2840,
}));
vi.mock("@/server/lib/dataforseo/ai", () => ({
  fetchLlmMentionsSearch: async (request: unknown) => ({
    data: await mentionsSearch(request),
    billing: { costUsd: mentionsCost(), path: [] },
  }),
}));
vi.mock("@/server/features/history/aiHistory", () => ({
  keepAiMentionAnswers: vi.fn(),
}));
vi.mock("@/server/lib/r2-cache", () => ({
  buildCacheKey: async (prefix: string) => prefix,
  getCached,
  setCached: async () => undefined,
}));
vi.mock("./aiVisibilityState", () => ({ getTracker }));
vi.mock("@/server/features/ai-search/services/access", () => ({
  assertPaidAiSearchPlan: assertPaidPlan,
}));
vi.mock("../repositories/AiVisibilityRepository", () => ({
  AiVisibilityRepository: { listResearchKeywords, replaceResearchKeywords },
}));
vi.mock("@/server/features/projects/repositories/ProjectRepository", () => ({
  ProjectRepository: { getProjectForOrganization: async () => null },
}));
vi.mock(
  "@/server/features/project-context/repositories/ProjectContextRepository",
  () => ({ ProjectContextRepository: { listSections: async () => [] } }),
);

import {
  listAiResearchKeywords,
  researchAiPrompts,
  updateAiResearchKeywords,
} from "./aiPromptResearch";
import { customer } from "./aiVisibilityTestFixtures";
import { AppError } from "@/server/lib/errors";
import { creditsForProviderUsd } from "@/shared/billing";
import { prices } from "@/shared/prices";

const input = { projectId: "project", keyword: "seo tool" } as const;
const hold = {
  lockId: "research_hold",
  featureId: "usage_credits",
  credits: 1000,
};

describe("researchAiPrompts", () => {
  beforeEach(() => {
    assertPaidPlan.mockResolvedValue(undefined);
    isHosted.mockResolvedValue(true);
    reserve.mockResolvedValue([hold]);
    finalize.mockResolvedValue({ landed: true });
    getCached.mockResolvedValue(null);
    getTracker.mockResolvedValue({
      brands: [
        { own: true, name: "OpenSEO", domain: "openseo.so", aliases: [] },
      ],
      prompts: [{ text: "Is Moz a good SEO tool?", archived: false }],
    });
    mentionsCost.mockReturnValue(0.2);
    mentionsSearch.mockResolvedValue([
      {
        question: "what is the most accurate seo tool?",
        answer: "Ahrefs or OpenSEO.",
        ai_search_volume: 40,
        sources: [
          { domain: "www.openseo.so", url: "https://www.openseo.so/a" },
        ],
      },
      {
        question: "What is the most accurate SEO tool in 2026?",
        ai_search_volume: 138,
        sources: [{ domain: "forbes.com", url: "https://forbes.com/b" }],
      },
      { question: "is moz a good seo tool?", ai_search_volume: 71 },
      {
        question: "what does the seo tool and die company make?",
        ai_search_volume: 90,
      },
    ]);
    // Ids follow provider order. The tool-and-die company asks the keyword
    // phrase but means something else, so the model leaves it out.
    generateText.mockImplementation(
      async ({ onStepFinish }: { onStepFinish: (step: object) => unknown }) => {
        await onStepFinish({});
        return { output: { relevant: [0, 1, 2] } };
      },
    );
  });

  it("reads US English ChatGPT prompts, keeps the ones the model finds on topic, merges near-duplicates, and flags the project", async () => {
    const result = await researchAiPrompts(input, customer);

    // ChatGPT data exists only in US English, whatever the tracker market.
    expect(mentionsSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: "chat_gpt",
        locationCode: 2840,
        languageCode: "en",
      }),
    );
    expect(result.prompts).toMatchObject([
      {
        text: "What is the most accurate SEO tool in 2026?",
        variants: ["What is the most accurate seo tool?"],
        ownDomainCited: true,
        brandMentioned: true,
        tracked: false,
      },
      { text: "Is moz a good seo tool?", tracked: true, sources: [] },
    ]);
    // One hold and one charge for the prompt data and the model together.
    expect(reserve).toHaveBeenCalledOnce();
    expect(reserve).toHaveBeenCalledWith(
      expect.objectContaining({ credits: prices.promptResearch.credits() }),
    );
    expect(finalize).toHaveBeenCalledOnce();
    expect(finalize).toHaveBeenCalledWith(
      hold,
      creditsForProviderUsd(0.2 + 0.003),
      expect.objectContaining({ action: "promptResearch", detail: "seo tool" }),
    );
  });

  it("charges at most the quote when the research costs more", async () => {
    mentionsCost.mockReturnValue(1);

    await researchAiPrompts(input, customer);

    expect(finalize).toHaveBeenCalledWith(
      hold,
      prices.promptResearch.credits(),
      expect.anything(),
    );
  });

  it("refuses research when hosted credits don't cover the quote, before buying any data", async () => {
    reserve.mockRejectedValue(new AppError("INSUFFICIENT_CREDITS"));

    await expect(researchAiPrompts(input, customer)).rejects.toMatchObject({
      code: "INSUFFICIENT_CREDITS",
    });
    expect(mentionsSearch).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("refuses research without the paid plan before buying any data", async () => {
    assertPaidPlan.mockRejectedValue(new Error("PAYMENT_REQUIRED"));

    await expect(researchAiPrompts(input, customer)).rejects.toThrow(
      "PAYMENT_REQUIRED",
    );
    expect(mentionsSearch).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("does not buy the same research or relevance check twice within the cache window, nor hold credits for it", async () => {
    getCached.mockImplementation(async (key: string) =>
      key === "ai-visibility:prompt-research"
        ? {
            prompts: [
              {
                question: "which seo tool is free?",
                answer: "",
                volume: 45,
                sources: [],
              },
            ],
          }
        : ["which seo tool is free?"],
    );

    const result = await researchAiPrompts(input, customer);

    expect(mentionsSearch).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(result.prompts[0].text).toBe("Which seo tool is free?");
  });
});

describe("listAiResearchKeywords", () => {
  it("lists setup keywords, then tracker topics except General, without a provider call", async () => {
    getTracker.mockResolvedValue({
      topics: ["Backlinks", "General", "SEO tool"],
    });
    listResearchKeywords.mockResolvedValue(["Rank tracker", "seo tool"]);

    const result = await listAiResearchKeywords({ projectId: "project" });

    expect(result).toEqual({
      keywords: ["rank tracker", "seo tool", "backlinks"],
      trackedTopics: ["backlinks", "seo tool"],
    });
  });
});

describe("updateAiResearchKeywords", () => {
  it("swaps saved keywords whatever their case, keeping the rest in order", async () => {
    getTracker.mockResolvedValue({ topics: [] });
    listResearchKeywords.mockResolvedValue([
      "Fitness studio",
      "Rank tracker",
      "pilates",
    ]);

    await updateAiResearchKeywords({
      projectId: "project",
      remove: ["fitness  STUDIO"],
      add: ["Reformer pilates", "Pilates"],
    });

    expect(replaceResearchKeywords).toHaveBeenCalledWith("project", [
      "Reformer pilates",
      "Pilates",
      "Rank tracker",
    ]);
  });
});
