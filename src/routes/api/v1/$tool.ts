import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

export const Route = createFileRoute("/api/v1/$tool")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleRestToolRequest } =
          await import("@/server/rest-api/restTools");
        return handleRestToolRequest(request, params.tool, env);
      },
    },
  },
});
