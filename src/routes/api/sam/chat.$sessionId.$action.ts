import { createFileRoute } from "@tanstack/react-router";

async function handle(request: Request, sessionId: string, action: string) {
  const { handleSamChatRequest } = await import("@/server/sam-api/chat");
  return handleSamChatRequest(request, sessionId, action);
}

export const Route = createFileRoute("/api/sam/chat/$sessionId/$action")({
  server: {
    handlers: {
      // GET history or stream (rejoin); POST send, abort or rewind.
      GET: ({ request, params }) =>
        handle(request, params.sessionId, params.action),
      POST: ({ request, params }) =>
        handle(request, params.sessionId, params.action),
    },
  },
});
