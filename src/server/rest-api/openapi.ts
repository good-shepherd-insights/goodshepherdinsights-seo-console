import { z } from "zod";
import { PRODUCT_NAME } from "@/shared/branding";
import { restTools } from "@/server/rest-api/restTools";

// The REST API's OpenAPI 3.1 document, built from the tools' own zod schemas
// so it cannot drift from what the API accepts and returns.

const errorSchema = {
  type: "object",
  required: ["error", "error_description"],
  properties: {
    error: { type: "string" },
    error_description: { type: "string" },
  },
};

const jsonSchema = (schema: z.ZodType, io: "input" | "output") =>
  z.toJSONSchema(schema, { io, unrepresentable: "any" });

let document: ReturnType<typeof buildDocument> | undefined;

export function openApiDocument(baseUrl: string) {
  document ??= buildDocument();
  return { ...document, servers: [{ url: baseUrl }] };
}

function buildDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: `${PRODUCT_NAME} API`,
      version: "1",
      description:
        "Each endpoint runs one tool with a JSON body and answers with its result. Paid tools use the organization's credits, as in the app.",
    },
    security: [{ bearer: [] }, { apiKeyHeader: [] }],
    components: {
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description: "An API key from Settings (oseo_…).",
        },
        apiKeyHeader: { type: "apiKey", in: "header", name: "x-api-key" },
      },
      schemas: { Error: errorSchema },
    },
    paths: Object.fromEntries(
      [...restTools().values()].map((tool) => [
        `/api/v1/${tool.name}`,
        {
          post: {
            operationId: tool.name,
            summary: tool.title ?? tool.name,
            description: tool.description,
            requestBody: {
              required: true,
              content: {
                "application/json": { schema: jsonSchema(tool.input, "input") },
              },
            },
            responses: {
              "200": {
                description: "The tool's result.",
                content: {
                  "application/json": {
                    schema: tool.output
                      ? jsonSchema(tool.output, "output")
                      : { type: "object" },
                  },
                },
              },
              default: {
                description: "An error.",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Error" },
                  },
                },
              },
            },
          },
        },
      ]),
    ),
  };
}
