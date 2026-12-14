import { z } from "zod";
import { assertPaidAiSearchPlan } from "@/server/features/ai-search/services/access";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import {
  brandLookupInputSchema,
  brandLookupResultSchema,
} from "@/types/schemas/ai-search";

const inputSchema = brandLookupInputSchema.extend({
  projectId: projectIdSchema,
  query: brandLookupInputSchema.shape.query.describe(
    'A brand name ("Acme") or a domain or URL ("acme.com", "acme.com/blog").',
  ),
  competitors: brandLookupInputSchema.shape.competitors.describe(
    "Up to 5 competitor brands or domains to compare share of voice against.",
  ),
});

export const lookupBrandTool = {
  name: "lookup_brand",
  config: {
    title: "Look up a brand in AI search",
    description:
      "How often ChatGPT and Google AI Overviews mention a brand or domain: mentions, AI search volume, share of voice against competitors, the prompts that mention it, and the pages they cite. Runs in the project's market (ChatGPT data is US only). Paid plan only. Uses credits; the same lookup is free for 24 hours. For tracking chosen prompts over time, use the AI visibility tools instead.",
    inputSchema: inputSchema.shape,
    outputSchema: brandLookupResultSchema
      // Nested rows stay open too: cached clients must accept added fields.
      .extend({
        scope: looseObjectOutputSchema.nullable(),
        perPlatform: z.array(looseObjectOutputSchema),
        shareOfVoice: looseObjectOutputSchema.nullable(),
        topPages: z.array(looseObjectOutputSchema),
        topQueries: z.array(looseObjectOutputSchema),
        monthlyVolume: z.array(looseObjectOutputSchema),
        ...optionalMetaOutputSchema,
      })
      .loose(),
    annotations: {
      readOnlyHint: true,
      openWorldHint: true,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<typeof inputSchema>, context) => {
      await assertPaidAiSearchPlan(context.auth.organizationId, "Brand Lookup");
      const { getBrandLookup } =
        await import("@/server/features/ai-search/services/brandLookup");
      const result = await getBrandLookup(
        {
          ...args,
          locationCode: context.project.locationCode,
          languageCode: context.project.languageCode,
        },
        context.billing,
      );
      const meta = buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/brand-lookup`,
        { q: args.query },
      );
      return mcpResponse({
        text: `Brand lookup for ${args.query}.\n${meta.url}\n${JSON.stringify(result)}`,
        meta,
        structuredContent: result,
      });
    },
  ),
};
