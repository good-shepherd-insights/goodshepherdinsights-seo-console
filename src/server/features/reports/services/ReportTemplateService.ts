import { ReportTemplateRepository } from "@/server/features/reports/repositories/ReportTemplateRepository";
import { AppError } from "@/server/lib/errors";
import { formatCount } from "@/shared/format";
import {
  MONTHLY_RANKING_TEMPLATE,
  REPORT_BLOCKS,
  reportBlockListSchema,
  type ReportBlock,
} from "@/shared/report-blocks";
import {
  REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS,
  REPORT_TEMPLATE_MAX_INSTRUCTIONS_CHARS,
  REPORT_TEMPLATE_MAX_NAME_CHARS,
  REPORT_TEMPLATE_MAX_PER_PROJECT,
  type ReportTemplate,
} from "@/types/schemas/report-templates";

// Report templates: the named briefs agents follow when writing a report.
// Every caller (server function, MCP tool, SAM) comes through here, so the caps
// and the refusal copy exist once. Authorization is NOT done here — the caller
// has already authorized `projectId` and every query is scoped to it.

type StoredTemplate = NonNullable<
  Awaited<ReturnType<typeof ReportTemplateRepository.getTemplate>>
>;

/**
 * A template saved before blocks gets a block list made from its
 * instructions, stored once, so every reader sees the same blocks.
 */
async function withBlocks(template: StoredTemplate): Promise<ReportTemplate> {
  if (template.blocks) return { ...template, blocks: template.blocks };
  const blocks = blocksFromInstructions(template.instructions);
  await ReportTemplateRepository.setBlocks(
    template.projectId,
    template.id,
    blocks,
  ).catch((error: unknown) => {
    console.error("report-template.blocks migrate failed:", error);
  });
  return { ...template, blocks };
}

/** This project's templates, and the room left under the cap. */
async function listReportTemplates(projectId: string): Promise<{
  templates: ReportTemplate[];
  remaining: number;
}> {
  const stored = await ReportTemplateRepository.listTemplates(projectId);
  const templates = await Promise.all(stored.map(withBlocks));
  return {
    templates,
    remaining: Math.max(0, REPORT_TEMPLATE_MAX_PER_PROJECT - templates.length),
  };
}

async function getReportTemplate(
  projectId: string,
  templateId: string,
): Promise<ReportTemplate> {
  const template = await ReportTemplateRepository.getTemplate(
    projectId,
    templateId,
  );
  if (!template) throw notFound(templateId);
  return withBlocks(template);
}

// Words in an old template's section list, and the blocks they stand for.
const SECTION_BLOCKS: [RegExp, ReportBlock["type"][]][] = [
  [/summary|overview|verdict|tl;?dr/i, ["summary"]],
  [/rank|position|keyword/i, ["rank_kpis", "rank_bands", "rank_table"]],
  [/map|local|grid|gbp|business profile/i, ["local_kpis", "local_grid"]],
  [/review/i, ["reviews_summary"]],
  [
    /search console|click|impression|traffic|quer/i,
    ["gsc_kpis", "gsc_queries"],
  ],
  [/analytics|ga4|session|conversion/i, ["ga4_kpis"]],
  [/backlink|link/i, ["backlinks_kpis", "backlinks_compare"]],
  [/audit|technical|health|speed|crawl|issue/i, ["audit_kpis", "audit_issues"]],
  [/competitor/i, ["competitors_table"]],
  [/\bai\b|chatgpt|answer engine|llm/i, ["ai_kpis", "ai_share"]],
  [/next step|recommend|action|to.?do|priorit/i, ["recommendations"]],
  [/method|source/i, ["methods"]],
  [/sign.?off|contact|questions\?/i, ["sign_off"]],
];

/**
 * A sensible block list for a template written as instructions: its sections
 * in order, each as the blocks that show it, then next steps and sources.
 */
function blocksFromInstructions(instructions: string): ReportBlock[] {
  const blocks: ReportBlock[] = [];
  const types = new Set<string>();
  const add = (type: ReportBlock["type"], extra: Partial<ReportBlock> = {}) => {
    if (types.has(type)) return;
    types.add(type);
    blocks.push({ id: `b${blocks.length + 1}`, type, ...extra });
  };
  const lines = instructions
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    for (const [pattern, mapped] of SECTION_BLOCKS) {
      if (!pattern.test(line)) continue;
      for (const type of mapped) {
        add(
          type,
          type === "summary"
            ? {
                prompt:
                  "Three sentences on what changed and what matters most.",
              }
            : type === "recommendations"
              ? {
                  title: "Next steps",
                  prompt: "The next steps, most important first.",
                }
              : type === "sign_off"
                ? { text: "Questions about this report? Reply to this email." }
                : {},
        );
      }
      break;
    }
  }
  if (!types.has("summary")) {
    blocks.unshift({
      id: `b${blocks.length + 1}`,
      type: "summary",
      prompt: "Three sentences on what changed and what matters most.",
    });
    types.add("summary");
  }
  add("recommendations", {
    title: "Next steps",
    prompt: "The next steps, most important first.",
  });
  add("methods");
  return blocks;
}

/** The block list in words: what list_report_templates and old agents read. */
function outlineBlocks(blocks: ReportBlock[]): string {
  return blocks
    .map((block, index) => {
      const def = REPORT_BLOCKS[block.type];
      const name = block.title ? `${def.label}: ${block.title}` : def.label;
      const say = block.prompt ? ` (SAM: ${block.prompt})` : "";
      return `${index + 1}. ${name}${say}`;
    })
    .join("\n")
    .slice(0, REPORT_TEMPLATE_MAX_INSTRUCTIONS_CHARS);
}

function notFound(templateId: string) {
  return new AppError(
    "NOT_FOUND",
    `No report template ${templateId} in this project. Call list_report_templates to see what exists.`,
  );
}

type SaveParams = {
  projectId: string;
  templateId?: string;
  name: string;
  description: string;
  /** Words only: the outline of the blocks is written when blocks are given. */
  instructions?: string;
  /** The ordered block list. Without it, blocks are made from instructions. */
  blocks?: unknown;
  /** Left as stored when not given. */
  branding?: ReportTemplate["branding"];
  schedule?: ReportTemplate["schedule"];
  /** Client label, stamped by the server. Never taken from the model. */
  createdBy: string;
  /** From the authenticated context, and nowhere else. */
  createdByUserId: string;
};

/**
 * Create-or-update in one call. Everything is validated before anything is
 * written, so a rejected save leaves the stored template untouched.
 */
async function saveReportTemplate(params: SaveParams): Promise<{
  templateId: string;
  name: string;
  created: boolean;
}> {
  const name = params.name.trim();
  const description = params.description.trim();
  let blocks: ReportBlock[] | null = null;
  if (params.blocks !== undefined) {
    const parsed = reportBlockListSchema.safeParse(params.blocks);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        `The block list isn't valid: ${parsed.error.issues
          .slice(0, 3)
          .map(
            (issue) => `${issue.path.join(".") || "blocks"}: ${issue.message}`,
          )
          .join("; ")}. Use only block types from list_report_blocks.`,
      );
    }
    blocks = parsed.data;
  }
  const instructions = (
    params.instructions?.trim() || (blocks ? outlineBlocks(blocks) : "")
  ).trim();

  if (name.length === 0) {
    throw new AppError("VALIDATION_ERROR", "Give the template a name.");
  }
  if (name.length > REPORT_TEMPLATE_MAX_NAME_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Name is ${formatCount(name.length)} characters; the limit is ${formatCount(REPORT_TEMPLATE_MAX_NAME_CHARS)}. Shorten it and save again.`,
    );
  }
  if (description.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Add a one-line description saying when to use this template. It is what an agent reads to decide.",
    );
  }
  if (description.length > REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Description is ${formatCount(description.length)} characters; the limit is ${formatCount(REPORT_TEMPLATE_MAX_DESCRIPTION_CHARS)}. It is one line saying when to use the template — move the detail into the instructions.`,
    );
  }
  if (instructions.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Add blocks, or instructions naming the sections in order.",
    );
  }
  if (instructions.length > REPORT_TEMPLATE_MAX_INSTRUCTIONS_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Instructions are ${formatCount(instructions.length)} characters; the limit is ${formatCount(REPORT_TEMPLATE_MAX_INSTRUCTIONS_CHARS)}. A template is a brief, not the report — say the audience, the sections in order, the tone and the sign-off, and cut the rest.`,
    );
  }

  // One read serves the existence check, the duplicate-name check and the cap.
  const templates = await ReportTemplateRepository.listTemplates(
    params.projectId,
  );
  const existing = params.templateId
    ? templates.find((template) => template.id === params.templateId)
    : undefined;
  if (params.templateId && !existing) {
    throw notFound(params.templateId);
  }

  // A name that appears twice in a project makes "use the monthly check-in
  // template" ambiguous, so a rename clears the same bar as a create.
  const lowerName = name.toLowerCase();
  const clash = templates.find(
    (template) =>
      template.name.toLowerCase() === lowerName && template.id !== existing?.id,
  );
  if (clash) {
    throw new AppError(
      "VALIDATION_ERROR",
      `A template named "${clash.name}" exists in this project (id ${clash.id}). Pass its templateId to update it, or choose another name.`,
    );
  }

  if (existing) {
    await ReportTemplateRepository.updateTemplate({
      templateId: existing.id,
      projectId: params.projectId,
      name,
      description,
      instructions,
      blocks: blocks ?? existing.blocks ?? blocksFromInstructions(instructions),
      branding: params.branding,
      schedule: params.schedule,
    });
    return { templateId: existing.id, name, created: false };
  }

  // Plain read-then-write: concurrent saves can both pass at the cap, which is
  // accepted — this is a guardrail, not an invariant, and the next save refuses.
  if (templates.length >= REPORT_TEMPLATE_MAX_PER_PROJECT) {
    throw new AppError(
      "VALIDATION_ERROR",
      `This project has ${formatCount(REPORT_TEMPLATE_MAX_PER_PROJECT)} report templates, the limit. Delete one from the Templates page.`,
    );
  }

  const id = crypto.randomUUID();
  await ReportTemplateRepository.insertTemplate({
    id,
    projectId: params.projectId,
    name,
    description,
    instructions,
    blocks: blocks ?? blocksFromInstructions(instructions),
    branding: params.branding,
    schedule: params.schedule,
    createdBy: params.createdBy,
    createdByUserId: params.createdByUserId,
  });
  return { templateId: id, name, created: true };
}

async function deleteReportTemplate(
  projectId: string,
  templateId: string,
): Promise<void> {
  const deleted = await ReportTemplateRepository.deleteTemplate(
    projectId,
    templateId,
  );
  if (!deleted) throw notFound(templateId);
}

/**
 * Adds the starter "Monthly ranking report" to a project, unless a template
 * of that name is already there.
 */
async function addStarterTemplate(params: {
  projectId: string;
  createdBy: string;
  createdByUserId: string;
}): Promise<{ templateId: string; created: boolean }> {
  const templates = await ReportTemplateRepository.listTemplates(
    params.projectId,
  );
  const lower = MONTHLY_RANKING_TEMPLATE.name.toLowerCase();
  const found = templates.find((t) => t.name.toLowerCase() === lower);
  if (found) return { templateId: found.id, created: false };
  const saved = await saveReportTemplate({
    ...params,
    name: MONTHLY_RANKING_TEMPLATE.name,
    description: MONTHLY_RANKING_TEMPLATE.description,
    blocks: MONTHLY_RANKING_TEMPLATE.blocks,
  });
  return { templateId: saved.templateId, created: true };
}

export const ReportTemplateService = {
  listReportTemplates,
  addStarterTemplate,
  outlineBlocks,
  getReportTemplate,
  saveReportTemplate,
  deleteReportTemplate,
} as const;
