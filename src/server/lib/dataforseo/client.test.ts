/* eslint-disable max-lines */
import { describe, expect, it, vi } from "vitest";
import {
  AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
  creditsForProviderUsd,
} from "@/shared/billing";
import { prices } from "@/shared/prices";

interface CheckCallArg {
  customerId: string;
  featureId: string;
  requiredBalance?: number;
  lock?: { lockId: string };
}

interface CheckResult {
  allowed: boolean;
  balance: { remaining: number } | null;
}

interface FinalizeCallArg {
  lockId: string;
  action: "confirm" | "release";
  overrideValue?: number;
}

const {
  checkMock,
  finalizeMock,
  getOrCreateMock,
  isHostedServerAuthModeMock,
  mockEnv,
  agentWallets,
} = vi.hoisted(() => ({
  agentWallets: { getById: vi.fn(), addSpent: vi.fn() },
  checkMock: vi.fn<(arg: CheckCallArg) => Promise<CheckResult>>(),
  finalizeMock:
    vi.fn<(arg: FinalizeCallArg) => Promise<{ success: boolean }>>(),
  getOrCreateMock: vi.fn(),
  isHostedServerAuthModeMock: vi.fn(),
  mockEnv: {},
}));

vi.mock("cloudflare:workers", () => ({
  env: mockEnv,
  waitUntil: vi.fn(),
}));

vi.mock("@/server/billing/autumn", () => ({
  autumn: {
    check: checkMock,
    balances: { finalize: finalizeMock },
  },
  AUTUMN_TRACK_RETRY_OPTIONS: {},
}));

// Keep the real subscription module (reserve/settle run against the mocked
// autumn facade) and only stub the customer lookup, so the hold logic stays
// exercised end to end through the client.
vi.mock("@/server/billing/subscription", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    getOrCreateOrganizationCustomer: getOrCreateMock,
  };
});

vi.mock("@/server/features/agent-wallets/AgentWalletRepository", () => ({
  AgentWalletRepository: agentWallets,
}));

vi.mock("@/server/lib/runtime-env", () => ({
  isHostedServerAuthMode: isHostedServerAuthModeMock,
}));

vi.mock("@/server/lib/posthog", () => ({
  captureServerEvent: vi.fn(),
}));

vi.mock("@/server/email/onboarding-drip", () => ({
  sendCreditsExhaustedEvent: vi.fn(),
}));

// Mock every section module the client wraps so meterDataforseoCall's
// `execute()` resolves to a controllable fixture.
vi.mock("@/server/lib/dataforseo/labs", () => ({
  fetchRelatedKeywords: vi.fn(),
  fetchKeywordSuggestions: vi.fn(),
  fetchKeywordIdeas: vi.fn(),
  fetchDomainRankOverview: vi.fn(),
  fetchRankedKeywords: vi.fn(),
  fetchRelevantPages: vi.fn(),
  fetchKeywordOverview: vi.fn(),
  fetchSerpCompetitors: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/serp", () => ({
  postSerpTask: vi.fn(),
  postRankCheckTasks: vi.fn(),
  fetchLocalSerp: vi.fn(),
  postLocalSerpTasks: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/business", () => ({
  fetchBusinessListingsSearch: vi.fn(),
  fetchQuestionsAnswers: vi.fn(),
  fetchMyBusinessInfo: vi.fn(),
  postGoogleReviewsTask: vi.fn(),
  postMyBusinessUpdatesTask: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/google-ads", () => ({
  fetchAdsKeywordIdeas: vi.fn(),
  fetchAdsSearchVolume: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/backlinks", () => ({
  fetchBacklinksSummary: vi.fn(),
  fetchBacklinksRows: vi.fn(),
  fetchReferringDomains: vi.fn(),
  fetchDomainPagesSummary: vi.fn(),
  fetchBacklinksHistory: vi.fn(),
}));
vi.mock("@/server/features/history/backlinkHistory", () => ({
  keepBacklinks: vi.fn(),
  keepReferringDomains: vi.fn(),
  keepBacklinkPages: vi.fn(),
  keepBacklinkHistory: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/lighthouse", () => ({
  fetchLighthouseResult: vi.fn(),
}));
vi.mock("@/server/lib/dataforseo/ai", () => ({
  fetchLlmMentionsSearch: vi.fn(),
  fetchLlmAggregatedMetrics: vi.fn(),
  fetchLlmTopPages: vi.fn(),
  fetchLlmCrossAggregatedMetrics: vi.fn(),
  fetchLlmResponse: vi.fn(),
}));

vi.mock("@/server/lib/dataforseo/ai-tracking", () => ({
  fetchAiTrackingLiveAnswer: vi.fn(),
}));

import { waitUntil } from "cloudflare:workers";
import { createDataforseoClient } from "@/server/lib/dataforseo/client";
import { withDataforseoSlots } from "@/server/lib/dataforseo/request-slots";
import { AppError } from "@/server/lib/errors";
import {
  fetchBacklinksRows,
  fetchBacklinksSummary,
} from "@/server/lib/dataforseo/backlinks";
import { keepBacklinks } from "@/server/features/history/backlinkHistory";
import { postSerpTask } from "@/server/lib/dataforseo/serp";
import { fetchAiTrackingLiveAnswer } from "@/server/lib/dataforseo/ai-tracking";

const billingCustomer = {
  organizationId: "org_123",
  userId: "user_123",
  userEmail: "alice@example.com",
};

const backlinksInput = {
  target: "example.com",
};
const backlinksPath = ["v3", "backlinks", "summary", "live"];

// Below the summary estimate, as a real charge is (the estimate is an upper bound).
const RAW_COST = 0.02;
const EXPECTED_CREDITS = creditsForProviderUsd(RAW_COST);
const ESTIMATED_CREDITS = prices.backlinksSummary.credits(backlinksInput);

function setupHostedMode() {
  isHostedServerAuthModeMock.mockResolvedValue(true);
  getOrCreateMock.mockResolvedValue({ id: "org_123" });
  finalizeMock.mockResolvedValue({ success: true });
}

// Monthly balance only; topup reads empty.
function mockMonthlyBalance(monthly: number) {
  checkMock.mockImplementation(async (args) => {
    const remaining =
      args.featureId === AUTUMN_SEO_DATA_BALANCE_FEATURE_ID ? monthly : 0;
    return {
      allowed: remaining >= (args.requiredBalance ?? 1),
      balance: { remaining },
    };
  });
}

function mockDataforseoResult(costUsd: number) {
  vi.mocked(fetchBacklinksSummary).mockResolvedValue({
    data: { rank: 42 },
    billing: { costUsd, path: backlinksPath },
  });
}

describe("metered client", () => {
  it("skips billing in non-hosted mode", async () => {
    isHostedServerAuthModeMock.mockResolvedValue(false);
    mockDataforseoResult(RAW_COST);

    const client = createDataforseoClient(billingCustomer);
    const result = await client.backlinks.summary(backlinksInput);

    expect(result).toEqual({ rank: 42 });
    expect(checkMock).not.toHaveBeenCalled();
    expect(finalizeMock).not.toHaveBeenCalled();
  });

  it("returns a paid result even when keeping its history fails", async () => {
    isHostedServerAuthModeMock.mockResolvedValue(false);
    vi.mocked(fetchBacklinksRows).mockResolvedValue({
      data: { items: [], totalCount: 0 },
      billing: { costUsd: RAW_COST, path: backlinksPath },
    });
    vi.mocked(keepBacklinks).mockRejectedValue(new Error("D1 down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const client = createDataforseoClient({
      ...billingCustomer,
      projectId: "proj_1",
    });
    const result = await client.backlinks.rows(backlinksInput);

    expect(result).toEqual({ items: [], totalCount: 0 });
    expect(keepBacklinks).toHaveBeenCalled();
  });

  it("holds the estimate, then confirms the hold at the billed cost", async () => {
    setupHostedMode();
    mockMonthlyBalance(5000);
    mockDataforseoResult(RAW_COST);

    const client = createDataforseoClient(billingCustomer);
    const result = await client.backlinks.summary(backlinksInput);

    expect(result).toEqual({ rank: 42 });
    expect(checkMock).toHaveBeenCalledTimes(1);
    const [holdCall] = checkMock.mock.calls[0];
    expect(holdCall).toMatchObject({
      customerId: "org_123",
      featureId: AUTUMN_SEO_DATA_BALANCE_FEATURE_ID,
      requiredBalance: ESTIMATED_CREDITS,
      // Autumn files the hold and the settle as separate usage events, so the
      // billing page's feature breakdown needs the feature on the hold too.
      properties: { creditFeature: "backlinks" },
    });
    expect(finalizeMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock.mock.calls[0][0]).toMatchObject({
      lockId: holdCall.lock?.lockId,
      action: "confirm",
      overrideValue: EXPECTED_CREDITS,
    });
  });

  it("in a request, returns before the settle and settles one hold at a time after it", async () => {
    setupHostedMode();
    mockMonthlyBalance(5000);
    mockDataforseoResult(RAW_COST);
    const finishFinalize: Array<() => void> = [];
    finalizeMock.mockImplementation(
      () =>
        new Promise((resolve) =>
          finishFinalize.push(() => resolve({ success: true })),
        ),
    );

    const client = createDataforseoClient(billingCustomer);
    const results = await withDataforseoSlots(() =>
      Promise.all([
        client.backlinks.summary(backlinksInput),
        client.backlinks.summary(backlinksInput),
      ]),
    );

    expect(results).toEqual([{ rank: 42 }, { rank: 42 }]);
    // Registered with the request, so a client disconnect can't skip them.
    expect(vi.mocked(waitUntil)).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(finalizeMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve));
    expect(finalizeMock).toHaveBeenCalledTimes(1);
    finishFinalize[0]();
    await vi.waitFor(() => expect(finalizeMock).toHaveBeenCalledTimes(2));
    finishFinalize[1]();
    await Promise.all(vi.mocked(waitUntil).mock.calls.map(([work]) => work));
  });

  it("outside a request (Workflows), waits for the settle before returning", async () => {
    setupHostedMode();
    mockMonthlyBalance(5000);
    mockDataforseoResult(RAW_COST);
    const finishFinalize: Array<() => void> = [];
    finalizeMock.mockReturnValue(
      new Promise((resolve) =>
        finishFinalize.push(() => resolve({ success: true })),
      ),
    );

    let returned = false;
    const call = createDataforseoClient(billingCustomer)
      .backlinks.summary(backlinksInput)
      .then(() => (returned = true));
    await vi.waitFor(() => expect(finalizeMock).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve));
    expect(returned).toBe(false);
    finishFinalize[0]();
    await call;
  });
});

describe("taskPostBatch", () => {
  const input = {
    keyword: "running shoes",
    locationCode: 2840,
    languageCode: "en",
    device: "desktop" as const,
    depth: 10,
  };
  const callEstimate = prices.serpSearch.credits(input);
  const billed = {
    data: "task-1",
    billing: {
      costUsd: 0.001,
      path: ["v3", "serp", "google", "organic", "task_post"],
    },
  };

  it("holds the batch's summed price once and settles once on the calls that succeeded", async () => {
    setupHostedMode();
    mockMonthlyBalance(5000);
    vi.mocked(postSerpTask)
      .mockResolvedValueOnce(billed)
      .mockRejectedValueOnce(
        new AppError("UPSTREAM_UNAVAILABLE", "DataForSEO timed out"),
      )
      .mockResolvedValueOnce(billed);

    const client = createDataforseoClient(billingCustomer);
    const settled = await client.serp.taskPostBatch([input, input, input]);

    expect(settled.map((outcome) => outcome.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
    ]);
    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(checkMock.mock.calls[0][0]).toMatchObject({
      requiredBalance: 3 * callEstimate,
    });
    expect(finalizeMock).toHaveBeenCalledTimes(1);
    expect(finalizeMock.mock.calls[0][0]).toMatchObject({
      action: "confirm",
      overrideValue: creditsForProviderUsd(0.002),
    });
  });

  it("refuses the whole batch, posting nothing, when no pool covers it", async () => {
    setupHostedMode();
    mockMonthlyBalance(2 * callEstimate);

    const client = createDataforseoClient(billingCustomer);
    await expect(
      client.serp.taskPostBatch([input, input, input]),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_CREDITS" });
    expect(postSerpTask).not.toHaveBeenCalled();
  });
});

describe("trackingLiveBatch", () => {
  it("charges live answers the one AI answer price, for the answers that arrived", async () => {
    setupHostedMode();
    mockMonthlyBalance(5000);
    vi.mocked(fetchAiTrackingLiveAnswer)
      .mockResolvedValueOnce({
        data: {
          status: "failed",
          message: "x",
          code: "INTERNAL_ERROR",
          retryable: false,
        },
        billing: { costUsd: 0.004, path: ["live"] },
      })
      .mockRejectedValueOnce(new AppError("UPSTREAM_UNAVAILABLE"));
    const input = {
      engine: "chatgpt" as const,
      task: { tag: "a", prompt: "p" },
      locationCode: 2840,
      languageCode: "en",
    };

    await createDataforseoClient(billingCustomer).aiSearch.trackingLiveBatch([
      input,
      input,
    ]);

    expect(checkMock.mock.calls[0][0]).toMatchObject({
      requiredBalance: prices.aiAnswers.credits([input, input]),
    });
    expect(finalizeMock.mock.calls[0][0]).toMatchObject({
      action: "confirm",
      overrideValue: prices.aiAnswers.credits([input]),
    });
  });
});
