import { z } from "zod";
import { ActionPlanService } from "@/server/features/action-plan/ActionPlanService";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import type { ActionPlan } from "@/shared/action-plan";

const inputSchema = { projectId: projectIdSchema } as const;
type Args = z.infer<z.ZodObject<typeof inputSchema>>;

const plain = (text: string) => text.replace(/\*\*/g, "");

export const getActionPlanTool = {
  name: "get_action_plan",
  config: {
    title: "Get the action plan",
    description:
      "Read the project's saved Action plan, as its page shows it: the goal it serves, where the business stands against its competitors, the ordered steps (each with why, what it should change, who does it, and whether it is marked done), the things that can wait, and the tool results it was built from, with savedAt. Stored only: uses no credits and never rebuilds the plan. Null when no plan has been made yet; it is made on its page once Getting Started is complete.",
    inputSchema,
    outputSchema: z.looseObject({
      plan: looseObjectOutputSchema.nullable(),
      done: z.array(z.string()),
      ...optionalMetaOutputSchema,
    }),
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(async (args: Args, context) => {
    const [rows, doneRows] = await Promise.all([
      SavedResultRepository.listByKind(args.projectId, "action_plan"),
      ActionPlanService.listDone(args.projectId),
    ]);
    const newest = rows[0];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written only by ActionPlanService.buildPlan through savedResult
    const plan = newest ? (newest.payload as ActionPlan) : null;
    const done = doneRows.map((row) => row.stepKey);
    const text = !plan
      ? "No action plan has been made for this project yet. It is made on the Action plan page once Getting Started is complete."
      : [
          `Action plan for ${plan.business.name}, made ${newest?.fetchedAt}.`,
          plain(plan.summary),
          plan.standing.length
            ? `Where they stand:\n${plan.standing
                .map(
                  (row) =>
                    `- ${row.label} (${row.status}): ${plain(row.text)} [${row.source}]`,
                )
                .join("\n")}`
            : null,
          plan.steps.length
            ? `Steps, in order:\n${plan.steps
                .map(
                  (step, index) =>
                    `${index + 1}. ${step.title}${done.includes(step.key) ? " (done)" : ""}\n   Why: ${plain(step.why)}\n   What it should change: ${plain(step.change)}\n   Who: ${step.who}${step.detail ? `\n   Details: ${step.detail}` : ""}\n   From: ${step.source}`,
                )
                .join("\n")}`
            : "No steps.",
          plan.later.length
            ? `Can wait:\n${plan.later.map((item) => `- ${item.title}: ${item.text}`).join("\n")}`
            : null,
          `Built from: ${plan.sources.map((source) => `${source.label} (${source.detail})`).join("; ")}.`,
        ]
          .filter(Boolean)
          .join("\n\n");
    return mcpResponse({
      text,
      meta: buildProjectMeta(
        context,
        args.projectId,
        `/p/${args.projectId}/reports/action-plan`,
      ),
      structuredContent: {
        plan: plan && { ...plan, savedAt: newest?.fetchedAt },
        done,
      },
    });
  }),
};
