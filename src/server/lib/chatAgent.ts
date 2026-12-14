import { z } from "zod";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";

// OpenRouter (with usage accounting on) reports the real USD cost of each
// response under providerMetadata.openrouter.usage.cost.
const openRouterUsageSchema = z.object({
  openrouter: z.object({ usage: z.object({ cost: z.number() }) }),
});

/**
 * The cost hosted billing settles, so hosted fails closed when it is missing.
 * Off hosted nothing is billed, and a self-host's own OPENROUTER_BASE_URL
 * provider may report no cost at all.
 */
export async function requireOpenRouterCostUsd(
  providerMetadata: unknown,
): Promise<number> {
  const parsed = openRouterUsageSchema.safeParse(providerMetadata);
  if (parsed.success) return parsed.data.openrouter.usage.cost;
  if (await isHostedServerAuthMode()) throw parsed.error;
  return 0;
}
