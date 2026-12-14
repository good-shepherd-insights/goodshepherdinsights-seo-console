import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/sam/usage")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleSamUsageRequest } =
          await import("@/server/sam-api/usage");
        return handleSamUsageRequest(request);
      },
    },
  },
});
