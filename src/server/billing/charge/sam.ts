import { AUTUMN_SAM_CREDITS_FEATURE_ID } from "@/shared/billing";
import { autumn } from "@/server/billing/autumn";

// SAM is the one exception to the price table (shared/prices.ts): its tokens
// are priced per model in Autumn's dashboard, on SAM's own sam_ai_credits
// pool, so each step is charged after it runs instead of held and settled.

/** Whether the organization has SAM credits to start a message on. */
export async function hasSamCredits(organizationId: string) {
  const { allowed, balance } = await autumn.check({
    customerId: organizationId,
    featureId: AUTUMN_SAM_CREDITS_FEATURE_ID,
    requiredBalance: 1,
  });
  // The SDK fails open (allowed, no balance) on a failed request.
  return allowed && balance != null;
}

/** One SAM model step's token counts, as Mastra reports them. */
type SamStepUsage = {
  /** Idempotency key: a step reported twice is charged once. */
  id: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  cacheCreationInputTokens: number;
  reasoningTokens: number;
};

/**
 * Charges one finished step at Autumn's price for its model, all of it even
 * past the balance (the step already cost money). Resolves whether credits
 * are left for the next step.
 */
export async function chargeSamStep(step: {
  organizationId: string;
  projectId: string;
  userId: string;
  sessionId: string;
  usage: SamStepUsage;
}): Promise<boolean> {
  const { usage } = step;
  // Autumn prices the model and its cached and reasoning tokens. Mastra's
  // totals include those pools; Autumn wants each one counted once.
  const result = await autumn
    .trackTokens(
      {
        customerId: step.organizationId,
        featureId: AUTUMN_SAM_CREDITS_FEATURE_ID,
        modelId: usage.modelId,
        // Never below zero: Autumn reads a negative count as a refund.
        inputTokens: Math.max(
          0,
          usage.inputTokens -
            usage.cachedInputTokens -
            usage.cacheCreationInputTokens,
        ),
        cacheReadTokens: usage.cachedInputTokens,
        cacheWriteTokens: usage.cacheCreationInputTokens,
        outputTokens: Math.max(0, usage.outputTokens - usage.reasoningTokens),
        reasoningTokens: usage.reasoningTokens,
        overageBehavior: "overflow",
        async: false,
        properties: {
          // The usage record every charge writes (see charge/index.ts).
          action: "samStep",
          label: "SAM",
          detail: usage.modelId,
          creditFeature: "agent",
          projectId: step.projectId,
          project_id: step.projectId,
          user_id: step.userId,
          session_id: step.sessionId,
        },
      },
      // Autumn refuses a repeat of the same key, so a retry never charges twice.
      { headers: { "Idempotency-Key": usage.id }, retryCodes: ["429"] },
    )
    .catch((error: unknown) => {
      // Autumn's answer to a key it has already charged.
      if (
        error instanceof Error &&
        "statusCode" in error &&
        error.statusCode === 409
      ) {
        return null;
      }
      throw error;
    });
  const left = result && "balance" in result ? result.balance?.remaining : 1;
  return (left ?? 0) > 0;
}
