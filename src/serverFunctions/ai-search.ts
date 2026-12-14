import { createServerFn } from "@tanstack/react-start";
import { getBrandLookup } from "@/server/features/ai-search/services/brandLookup";
import { explorePrompt as runExplorePrompt } from "@/server/features/ai-search/services/promptExplorer";
import { assertPaidAiSearchPlan } from "@/server/features/ai-search/services/access";
import { requireProjectContext } from "@/serverFunctions/middleware";
import { savedResult } from "@/server/features/saved-results/savedResult";
import {
  brandLookupInputSchema,
  promptExplorerInputSchema,
} from "@/types/schemas/ai-search";

export const lookupBrand = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(brandLookupInputSchema)
  .handler(async ({ data, context }) => {
    await assertPaidAiSearchPlan(context.organizationId, "Brand Lookup");
    const input = {
      ...data,
      projectId: context.projectId,
      locationCode: context.project.locationCode,
      languageCode: context.project.languageCode,
    };
    return savedResult({
      kind: "brand_lookup",
      context,
      target: data.query,
      request: input,
      fetch: () => getBrandLookup(input, context),
    });
  });

export const explorePrompt = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(promptExplorerInputSchema)
  .handler(async ({ data, context }) => {
    return savedResult({
      kind: "prompt_explorer",
      context,
      target: data.prompt,
      request: data,
      fetch: () =>
        runExplorePrompt({ ...data, projectId: context.projectId }, context),
    });
  });
