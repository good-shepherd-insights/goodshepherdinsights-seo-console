import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/sam/mcp")({
  server: {
    handlers: {
      // POST only: the server is stateless, so there is no stream to open.
      POST: async ({ request }) => {
        const { handleSamMcpRequest } = await import("@/server/sam-api/mcp");
        return handleSamMcpRequest(request);
      },
    },
  },
});
