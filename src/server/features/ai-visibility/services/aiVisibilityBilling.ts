import { settle, type Reservation } from "@/server/billing/charge";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { PostedAiTrackingTask } from "@/server/lib/dataforseo";
import { AiVisibilityRepository as repo } from "../repositories/AiVisibilityRepository";

/**
 * Autumn's longest lock, less a minute for clock skew: the run reads late
 * answers until shortly before it. A hold that expires first releases its
 * credits, so the run is not charged.
 */
export const AI_TRACKING_HOLD_TTL_MS = 24 * 60 * 60_000 - 60_000;

/** A posted batch's credit hold and the tasks it pays for, if they arrive. */
export type AiPostedHold = {
  reservation: Reservation;
  tasks: PostedAiTrackingTask[];
};

/**
 * Charges each posted batch for the answers it delivered and releases the
 * rest of its hold, so an answer DataForSEO never returned costs nothing. An
 * answer posted again arrived through its last task; the earlier ones failed.
 */
export async function settleAiRun(
  runId: string,
  customer: BillingCustomerContext,
  holds: AiPostedHold[],
) {
  const completed = new Set(
    (await repo.getObservations([runId]))
      .filter((row) => row.status === "completed")
      .map((row) => row.id),
  );
  const lastTask = new Map(
    holds.flatMap((hold) =>
      hold.tasks.map((task) => [task.tag, task.taskId] as const),
    ),
  );
  for (const hold of holds) {
    // DataForSEO's real cost of the answers that arrived, capped at the quote.
    const costUsd = hold.tasks
      .filter(
        (task) =>
          completed.has(task.tag) && lastTask.get(task.tag) === task.taskId,
      )
      .reduce((sum, task) => sum + task.costUsd, 0);
    await settle(customer, hold.reservation, { costUsd });
  }
}
