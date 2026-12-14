import { z } from "zod";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { aiProjectSchema } from "@/types/schemas/ai-visibility";

type Args = z.infer<typeof aiProjectSchema>;

export const listAiResearchKeywordsTool = {
  name: "list_ai_research_keywords",
  config: {
    title: "List Prompt Research keywords",
    description:
      "Read the keywords listed as Relevant keywords on the Prompt Research page: the saved keywords, then the AI tracking topics. Returns keywords, and trackedTopics, the tracker topics among them. Empty when none are saved yet. Uses no credits and starts no research. To edit the list, use update_ai_research_keywords; for the prompts people ask about a keyword, use research_ai_visibility_prompts.",
    inputSchema: aiProjectSchema.shape,
    outputSchema: z.looseObject({
      keywords: z.array(z.string()),
      trackedTopics: z.array(z.string()),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    // Like the other AI visibility tools, keep the service and its provider
    // clients out of the MCP and SAM startup graph.
    const { AiVisibilityService } =
      await import("@/server/features/ai-visibility/services/AiVisibilityService");
    const list = await AiVisibilityService.listResearchKeywords(args);
    return mcpResponse({
      text:
        list.keywords.length === 0
          ? "No Prompt Research keywords yet. Add them on the Prompt Research page."
          : `Prompt Research lists ${list.keywords.length} keywords: ${list.keywords.join(", ")}.${
              list.trackedTopics.length
                ? ` Tracked topics among them: ${list.trackedTopics.join(", ")}.`
                : ""
            }`,
      meta: buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/ai-visibility/research`,
      ),
      structuredContent: list,
    });
  }),
};
