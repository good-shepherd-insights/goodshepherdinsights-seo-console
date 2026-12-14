import { z } from "zod";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { formatModelLabel } from "@/shared/prompt-explorer-labels";
import { promptExplorerResultSchema } from "@/types/schemas/ai-search";

const MAX_PROMPTS = 10;
const ANSWER_CHARS = 800;

const inputSchema = {
  projectId: projectIdSchema,
  prompt: z
    .string()
    .trim()
    .max(500)
    .optional()
    .describe(
      "Optional text to match in the prompt, case ignored. Omit to read the most recent prompts.",
    ),
} as const;
type Args = z.infer<z.ZodObject<typeof inputSchema>>;

export const getSavedPromptExplorerTool = {
  name: "get_saved_prompt_explorer",
  config: {
    title: "Get saved Prompt Explorer results",
    description: `Read the Prompt Explorer results already saved for the project, as the Prompt Explorer page shows them: for each prompt, each model's answer, whether the highlighted brand was mentioned, and the sources it cited, with savedAt. The newest result per prompt, up to ${MAX_PROMPTS} prompts. Stored results only: uses no credits and never asks a model again, so results can be old. To ask a new prompt, use explore_prompt, which uses credits.`,
    inputSchema,
    outputSchema: z.looseObject({
      results: z.array(looseObjectOutputSchema),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    const match = args.prompt?.toLowerCase();
    const rows = await SavedResultRepository.listByKind(
      args.projectId,
      "prompt_explorer",
    );
    // Rows come newest first, so the first per prompt is its latest result.
    const seen = new Set<string>();
    const results = rows
      .flatMap((row) => {
        const parsed = promptExplorerResultSchema.safeParse(row.payload);
        if (!parsed.success) return [];
        const key = parsed.data.prompt.trim().toLowerCase();
        if (seen.has(key) || (match && !key.includes(match))) return [];
        seen.add(key);
        return [{ ...parsed.data, savedAt: row.fetchedAt }];
      })
      .slice(0, MAX_PROMPTS);

    const text =
      results.length === 0
        ? match
          ? `No saved Prompt Explorer result matches "${args.prompt}".`
          : "No Prompt Explorer results are saved for this project yet. Open Prompt Explorer to ask a prompt; it uses credits."
        : results
            .map((result) =>
              [
                `Prompt: "${result.prompt}" (saved ${result.savedAt}${result.highlightBrand ? `, brand highlighted: ${result.highlightBrand}` : ""})`,
                ...result.results.map((answer) => {
                  const model = formatModelLabel(answer.model);
                  if (answer.status === "error")
                    return `- ${model}: no answer (${answer.message})`;
                  const mentioned =
                    answer.brandMentioned === null
                      ? ""
                      : answer.brandMentioned
                        ? " Brand mentioned."
                        : " Brand not mentioned.";
                  const sources = [
                    ...new Set(
                      answer.citations.map(
                        (citation) => citation.domain ?? citation.url,
                      ),
                    ),
                  ];
                  const answerText =
                    answer.text.length > ANSWER_CHARS
                      ? `${answer.text.slice(0, ANSWER_CHARS)}…`
                      : answer.text;
                  return `- ${model}:${mentioned} Sources: ${sources.length ? sources.join(", ") : "none"}.\n  Answer: ${answerText.replace(/\s+/g, " ")}`;
                }),
              ].join("\n"),
            )
            .join("\n\n");

    return mcpResponse({
      text,
      meta: buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/prompt-explorer`,
      ),
      structuredContent: { results },
    });
  }),
};
