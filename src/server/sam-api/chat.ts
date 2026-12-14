import { waitUntil } from "cloudflare:workers";
import { z } from "zod";
import { getHostedBaseUrl } from "@/lib/auth";
import { resolveUserContextFromHeaders } from "@/middleware/ensure-user/resolve";
import { AppError } from "@/server/lib/errors";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import { SamSessionRepository } from "@/server/features/sam/SamSessionRepository";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { callSam } from "@/server/sam-api/pass";
import { hasSamCredits } from "@/server/billing/charge/sam";

// A short chat title from the first message.
function deriveTitle(text: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return "New chat";
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed;
}

const runSchema = z.object({ runId: z.uuid().toLowerCase() });
const rewindSchema = z.object({ messageId: z.string().min(1) });
const historySchema = z.array(z.looseObject({ id: z.string() }));
const sendSchema = z.union([
  z.object({ text: z.string().trim().min(1).max(8000) }),
  // A go-ahead or no for a paused tool call; SAM ids it "<its run>::<call>".
  z.object({
    messageId: z.string().min(1),
    approval: z.object({
      id: z.string().regex(/^[\w-]+::[\w-]+$/),
      approved: z.boolean(),
    }),
  }),
]);

export async function handleSamChatRequest(
  request: Request,
  sessionId: string,
  action: string,
): Promise<Response> {
  if (
    !(await isHostedServerAuthMode()) ||
    (request.method === "POST" &&
      request.headers.get("origin") !== new URL(getHostedBaseUrl()).origin)
  ) {
    return new Response("Not Found", { status: 404 });
  }
  const user = await resolveUserContextFromHeaders(request.headers).catch(
    (error: unknown) => {
      if (error instanceof AppError && error.code === "UNAUTHENTICATED") {
        return null;
      }
      throw error;
    },
  );
  if (!user) return new Response("Unauthorized", { status: 401 });
  const session = await SamSessionRepository.getActiveSession(
    sessionId,
    user.userId,
  );
  const project =
    session &&
    (await ProjectService.getAccessibleProject(user, session.projectId));
  if (!session || !project) return new Response("Forbidden", { status: 403 });

  const pass = {
    sub: user.userId,
    organizationId: user.organizationId,
    projectId: project.id,
    sessionId,
    project: {
      name: project.name,
      domain: project.domain,
      locationCode: project.locationCode,
      languageCode: project.languageCode,
    },
  };
  // Every request and response is built here: Mastra accepts far more than
  // SAM allows, and nothing of SAM's but the body reaches the browser.
  const callSamAs = async (path: string, body?: object) => {
    const response = await callSam(pass, path, { body });
    return response.ok
      ? new Response(response.body, {
          // 204: no run to rejoin.
          status: response.status,
          headers: {
            "cache-control": "no-store",
            "content-type":
              response.headers.get("content-type") ?? "application/json",
          },
        })
      : new Response("SAM is unavailable", {
          status: [400, 401, 403, 404].includes(response.status) ? 404 : 502,
        });
  };

  if (request.method === "GET") {
    // history: the chat as AI SDK messages; stream: rejoin the running reply.
    if (action === "history") return callSamAs(`/chat/${sessionId}/messages`);
    if (action === "stream") return callSamAs(`/chat/${sessionId}/stream`);
    return new Response("Not Found", { status: 404 });
  }
  const json: unknown = await request.json().catch(() => null);
  if (action === "rewind") {
    // Deletes a message and everything after it (undo, edit, retry).
    const rewind = rewindSchema.safeParse(json);
    if (!rewind.success) return new Response("Bad Request", { status: 400 });
    const history = await callSam(pass, `/chat/${sessionId}/messages`);
    const ids = historySchema
      .parse(history.ok ? await history.json() : [])
      .map((message) => message.id);
    const from = ids.indexOf(rewind.data.messageId);
    if (from === -1) return new Response("Not Found", { status: 404 });
    return callSamAs("/api/memory/messages/delete?agentId=sam", {
      messageIds: ids.slice(from),
    });
  }
  if (action === "abort") {
    const run = runSchema.safeParse(json);
    if (!run.success) return new Response("Bad Request", { status: 400 });
    return callSamAs(`/api/agents/sam/runs/${run.data.runId}/abort`, {});
  }
  const send = sendSchema.safeParse(json);
  if (action !== "send" || !send.success) {
    return new Response("Bad Request", { status: 400 });
  }
  // Each step is charged as it finishes, and a step that leaves no credits
  // stops the run (usage.ts), so a message only needs credits to start.
  if (!(await hasSamCredits(user.organizationId)))
    return new Response("Payment Required", { status: 402 });

  // SAM keeps the history, so only the new message goes. A go-ahead resumes the
  // paused run, streaming into the reply it paused (chatRoute's resumeData).
  const runId =
    "text" in send.data
      ? crypto.randomUUID()
      : send.data.approval.id.split("::")[0];
  const response = await callSamAs(
    "/chat",
    "text" in send.data
      ? {
          id: sessionId,
          runId,
          messages: [
            {
              id: runId,
              role: "user",
              parts: [{ type: "text", text: send.data.text }],
            },
          ],
        }
      : {
          id: sessionId,
          runId,
          // A go-ahead covers the rest of the run; a no ends it (SAM enforces both).
          resumeData: send.data.approval.approved
            ? { approved: true }
            : {
                approved: false,
                reason:
                  "The user cancelled. Make no more tool calls; say in one short line that nothing was run.",
              },
          messages: [{ id: send.data.messageId, role: "assistant", parts: [] }],
        },
  );
  // Stop aborts this run.
  response.headers.set("x-sam-run-id", runId);
  // The first message names the chat; later ones sort it to the top.
  waitUntil(
    session.title === "New chat" && "text" in send.data
      ? SamSessionRepository.setTitle(sessionId, deriveTitle(send.data.text))
      : SamSessionRepository.touch(sessionId),
  );
  return response;
}
