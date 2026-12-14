import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/v1/openapi.json")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { openApiDocument } = await import("@/server/rest-api/openapi");
        return Response.json(openApiDocument(new URL(request.url).origin));
      },
    },
  },
});
