import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiObservations } from "@/db/schema";
import { AiVisibilityRepository as repo } from "../repositories/AiVisibilityRepository";
import type { Reservation } from "@/server/billing/charge";
import { AppError } from "@/server/lib/errors";
import { settleAiRun, type AiPostedHold } from "./aiVisibilityBilling";
import { postAiBatch } from "./aiVisibilityCollection";
import { configuration, customer } from "./aiVisibilityTestFixtures";

const { testDb, charge, postTasks } = await vi.hoisted(async () => {
  const { createAiVisibilityTestDb } = await import("../aiVisibilityTestDb");
  return {
    testDb: await createAiVisibilityTestDb(),
    charge: { reserve: vi.fn(), settle: vi.fn(), release: vi.fn() },
    postTasks: vi.fn(),
  };
});
vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/db", () => ({ db: testDb.db }));
vi.mock("@/db/runBatch", () => ({ runBatch: testDb.runBatch }));
vi.mock("cloudflare:workflows", () => ({ NonRetryableError: Error }));
vi.mock("@/server/billing/charge", () => charge);
vi.mock("@/server/lib/dataforseo", () => ({ postAiTrackingTasks: postTasks }));

const market = { locationCode: 2840, languageCode: "en" };
const reservation = (credits: number): Reservation => ({
  action: "aiAnswers",
  label: "AI answers",
  creditFeature: "ai_prompt_responses",
  credits,
  holds: [{ lockId: `lock-${credits}`, featureId: "usage_credits", credits }],
  x402: false,
});

beforeEach(async () => {
  await testDb.seedProject();
  const rows = configuration({
    engines: ["chatgpt"],
    prompts: [{ text: "Which SEO tools?" }, { text: "Best rank tracker?" }],
  });
  await repo.saveConfiguration(rows);
  await repo.createRun(
    {
      id: "run",
      trackerId: rows.tracker.id,
      projectId: "project",
      trigger: "scheduled",
      status: "running",
      locationCode: 2840,
      languageCode: "en",
      createdAt: "2026-09-05T12:00:00.000Z",
    },
    rows.prompts.map((prompt, index) => ({
      id: `answer-${index}`,
      runId: "run",
      promptId: prompt.id,
      engine: "chatgpt",
      branded: false,
    })),
  );
});

describe("settleAiRun", () => {
  it("settles each hold once, for the answers it delivered, from serialized step state", async () => {
    await testDb.db.update(aiObservations).set({ status: "completed" });
    const holds = [
      {
        reservation: reservation(10),
        tasks: [
          // DataForSEO's backend failed it, so it was posted again below.
          { tag: "answer-0", taskId: "first", costUsd: 0.0011 },
        ],
      },
      {
        reservation: reservation(10),
        tasks: [
          { tag: "answer-0", taskId: "second", costUsd: 0.0011 },
          { tag: "answer-1", taskId: "b", costUsd: 0.0011 },
        ],
      },
    ] satisfies AiPostedHold[];

    // The workflow engine persists step output as JSON between steps.
    expect(JSON.parse(JSON.stringify(holds))).toEqual(holds);
    await settleAiRun("run", customer, holds);

    // The real cost of what arrived; settle caps it at the quote.
    expect(charge.settle.mock.calls).toEqual([
      [customer, holds[0].reservation, { costUsd: 0 }],
      [customer, holds[1].reservation, { costUsd: 0.0022 }],
    ]);
  });
});

describe("postAiBatch", () => {
  it("releases the hold and charges nothing when task_post fails", async () => {
    charge.reserve.mockResolvedValue(reservation(5));
    postTasks.mockRejectedValue(new AppError("UPSTREAM_UNAVAILABLE"));

    const posted = await postAiBatch("run", customer, market, {
      engine: "chatgpt",
      tasks: [{ tag: "answer-0", prompt: "Which SEO tools?" }],
    });

    expect(posted).toEqual({ pending: [], hold: null });
    expect(charge.release).toHaveBeenCalledExactlyOnceWith(
      customer,
      reservation(5),
    );
    expect(charge.settle).not.toHaveBeenCalled();
    expect(await repo.getObservation("answer-0")).toMatchObject({
      status: "failed",
    });
  });
});
