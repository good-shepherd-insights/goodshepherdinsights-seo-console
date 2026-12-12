import { z } from "zod";
import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { chargeSamStep } from "@/server/billing/charge/sam";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { verifySamPass } from "@/server/sam-api/pass";

const tokens = z.int().nonnegative();
const usageSchema = z.object({
  id: z.uuid(),
  modelId: z.string().min(1),
  inputTokens: tokens,
  outputTokens: tokens,
  cachedInputTokens: tokens.default(0),
  cacheCreationInputTokens: tokens.default(0),
  reasoningTokens: tokens.default(0),
});

export async function handleSamUsageRequest(
  request: Request,
): Promise<Response> {
  if (!(await isHostedServerAuthMode())) {
    return new Response("Not Found", { status: 404 });
  }
  const pass = await verifySamPass(request);
  if (!pass) return new Response("Unauthorized", { status: 401 });
  const parsed = usageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Bad Request", { status: 400 });
  const usage = parsed.data;

  const hasCreditsLeft = await chargeSamStep({
    organizationId: pass.organizationId,
    projectId: pass.projectId,
    userId: pass.sub,
    sessionId: pass.sessionId,
    usage,
  });

  // A removed member's run stops, after paying for the step it took.
  const membership = await AuthRepository.getMembership(
    pass.sub,
    pass.organizationId,
  );
  if (!membership) return new Response("Unauthorized", { status: 401 });
  return new Response(null, { status: hasCreditsLeft ? 204 : 402 });
}
