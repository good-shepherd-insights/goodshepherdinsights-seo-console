import { z } from "zod";
import {
  collectSpamReferringDomains,
  estimateSpamReferringDomainsCredits,
} from "@/server/features/backlinks/services/disavowService";
import { normalizeBacklinksTarget } from "@/server/lib/dataforseoBacklinksTarget";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import { optionalMetaOutputSchema } from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import {
  DISAVOW_CHECK_NOTE,
  DISAVOW_LINKS_TOOL_URL,
  buildDisavowFile,
  disavowPropertyNote,
} from "@/shared/disavow";
import { researchScopeSchema } from "@/shared/researchScope";
import {
  BACKLINKS_SCOPE_DESCRIPTION,
  DEFAULT_BACKLINKS_SPAM_THRESHOLD,
  backlinksScopeWithLegacySchema,
  resolveBacklinksScope,
} from "@/types/schemas/backlinks";

const inputSchema = {
  projectId: projectIdSchema,
  target: z
    .string()
    .min(1)
    .max(2048)
    .describe(
      "Domain whose spam referring domains to disavow (e.g. 'example.com').",
    ),
  scope: backlinksScopeWithLegacySchema
    .optional()
    .describe(
      `${BACKLINKS_SCOPE_DESCRIPTION} Subfolder scope is not supported here.`,
    ),
} as const;

const PRICING = estimateSpamReferringDomainsCredits(null);

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

export const buildDisavowFileTool = {
  name: "build_disavow_file",
  config: {
    title: "Build disavow file",
    description: `Build a Google disavow file (.txt) from every referring domain of a target flagged as spam (spam score ${DEFAULT_BACKLINKS_SPAM_THRESHOLD} or higher). Returns the file text, the domain list, and the URL of Google's Disavow Links tool. Most sites never need to disavow: review every domain with the user before they upload the file. Fetches the flagged domains in pages of ${PRICING.pageSize.toLocaleString("en-US")} at ~${PRICING.creditsPerPage} credits per page (at least one page), up to ${PRICING.maxPages} pages; pages fetched in the last 6 hours come from cache at no charge. Self-hosted deployments need the Backlinks API enabled on their DataForSEO account.`,
    inputSchema,
    outputSchema: z.looseObject({
      target: z.string(),
      scope: researchScopeSchema,
      domains: z.array(z.string()),
      fileText: z.string(),
      totalFlagged: z.number().nullable(),
      capped: z.boolean(),
      disavowToolUrl: z.string(),
      note: z.string(),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: false,
      openWorldHint: true,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    const scope = args.scope ? resolveBacklinksScope(args.scope) : undefined;
    const target = normalizeBacklinksTarget(args.target, { scope });
    const result = await collectSpamReferringDomains(
      { target: args.target, scope },
      context.billing,
    );
    const { domains } = result;
    const fileText = buildDisavowFile(domains, [
      `Disavow file for ${target.displayTarget}`,
      `Referring domains with a spam score of ${DEFAULT_BACKLINKS_SPAM_THRESHOLD} or higher`,
      "Review every domain before uploading",
    ]);
    const text = [
      `Disavow file for ${target.displayTarget} (scope: ${target.scope}):`,
      `- flagged referring domains: ${domains.length}`,
      `- pages fetched: ${result.pagesFetched} (~${PRICING.creditsPerPage} credits each unless cached)`,
      ...(result.capped
        ? [
            `- capped: stopped after ${result.pagesFetched} pages; ${result.totalCount ?? "more"} flagged in all`,
          ]
        : []),
      `- upload at: ${DISAVOW_LINKS_TOOL_URL}`,
      disavowPropertyNote(target.displayTarget),
      "",
      DISAVOW_CHECK_NOTE,
      "",
      domains.length === 0
        ? "No referring domains are flagged as spam."
        : fileText,
    ].join("\n");

    return mcpResponse({
      text,
      meta: buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/backlinks`,
        { target: args.target, scope: target.scope, tab: "domains" },
      ),
      structuredContent: {
        target: target.displayTarget,
        scope: target.scope,
        domains,
        fileText,
        totalFlagged: result.totalCount,
        capped: result.capped,
        disavowToolUrl: DISAVOW_LINKS_TOOL_URL,
        note: DISAVOW_CHECK_NOTE,
      },
    });
  }),
};
