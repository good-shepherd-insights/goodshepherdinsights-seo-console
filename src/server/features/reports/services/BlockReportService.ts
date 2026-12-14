import { ProjectContextRepository } from "@/server/features/project-context/repositories/ProjectContextRepository";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import {
  renderReportHtml,
  reportFacts,
  resolveBlocks,
  type ResolvedBlock,
} from "@/server/features/reports/blocks/render";
import type { ReportContext } from "@/server/features/reports/blocks/types";
import { ReportRepository } from "@/server/features/reports/repositories/ReportRepository";
import { ReportTemplateRepository } from "@/server/features/reports/repositories/ReportTemplateRepository";
import { ReportService } from "@/server/features/reports/services/ReportService";
import { ReportTemplateService } from "@/server/features/reports/services/ReportTemplateService";
import { AppError } from "@/server/lib/errors";
import {
  REPORT_BLOCKS,
  reportBlockListSchema,
  reportBlockTextSchema,
  type ReportBlock,
  type ReportBlockText,
} from "@/shared/report-blocks";

/*
 * Block reports: a template's ordered blocks, each filled from the project's
 * stored data, drawn as one report page. SAM only writes the words of the
 * text slots (by block id); it never writes markup. Making a report calls no
 * paid tool: every block reads what the project already has.
 */

async function context(input: {
  projectId: string;
  organizationId: string;
  texts?: ReportBlockText[];
  preview?: boolean;
}): Promise<ReportContext> {
  const project = await ProjectRepository.getProjectById(input.projectId);
  if (!project) throw new AppError("NOT_FOUND");
  const [brandName, competitors] = await Promise.all([
    ProjectContextRepository.getBrandName(project.id),
    ProjectContextRepository.listCompetitors(project.id),
  ]);
  const cache = new Map<string, Promise<unknown>>();
  return {
    project: {
      id: project.id,
      name: project.name,
      domain: project.domain,
      locationCode: project.locationCode,
    },
    organizationId: input.organizationId,
    brandName: brandName?.trim() || project.name,
    competitors: competitors.map((c) => ({
      domain: c.domain,
      name: (c as { name?: string | null }).name?.trim() || c.domain,
    })),
    now: new Date().toISOString(),
    once: <T>(key: string, read: () => Promise<T>) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each key is only ever stored by a read of the same T
      let hit = cache.get(key) as Promise<T> | undefined;
      if (!hit) {
        hit = read();
        cache.set(key, hit);
      }
      return hit;
    },
    texts: new Map((input.texts ?? []).map((text) => [text.blockId, text])),
    preview: input.preview ?? false,
  };
}

async function templateBlocks(projectId: string, templateId: string) {
  const template = await ReportTemplateService.getReportTemplate(
    projectId,
    templateId,
  );
  if (!template)
    throw new AppError(
      "NOT_FOUND",
      "No report template with that id in this project.",
    );
  return template;
}

const flat = (list: ReportBlock[]): ReportBlock[] =>
  list.flatMap((block) => [block, ...flat(block.children ?? [])]);

/** The blocks SAM writes words for, with what each needs. */
function slots(blocks: ReportBlock[]) {
  return flat(blocks).flatMap((block) => {
    const def = REPORT_BLOCKS[block.type];
    const kind =
      block.type === "summary" ? "text" : "sam" in def ? def.sam : undefined;
    if (!kind) return [];
    // A typed note or list needs no words from SAM.
    if (!block.prompt && (block.text || block.items?.length)) return [];
    return [
      {
        blockId: block.id,
        type: block.type,
        title: block.title ?? def.label,
        write: kind,
        prompt: block.prompt ?? null,
      },
    ];
  });
}

const all = (list: ResolvedBlock[]): ResolvedBlock[] =>
  list.flatMap((item) => [item, ...all(item.children)]);

function blockStates(resolved: ResolvedBlock[]) {
  return all(resolved).map(({ block, resolved: r }) => ({
    blockId: block.id,
    type: block.type,
    title: block.title ?? REPORT_BLOCKS[block.type].label,
    state: r.state,
    ...(r.missing ? { missing: r.missing } : {}),
  }));
}

/**
 * Everything SAM needs to write a block report: each block's state, the
 * numbers it may use, and the slots it fills. Free; reads stored data only.
 */
async function getReportData(input: {
  projectId: string;
  organizationId: string;
  templateId: string;
}) {
  const template = await templateBlocks(input.projectId, input.templateId);
  const ctx = await context(input);
  const resolved = await resolveBlocks(template.blocks, ctx);
  return {
    templateId: template.id,
    name: template.name,
    brandName: ctx.brandName,
    blocks: blockStates(resolved),
    facts: reportFacts(resolved),
    slots: slots(template.blocks),
  };
}

// Numbers SAM writes must come from the report's own facts. Small counts and
// years read as words, not data, so they pass.
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
function unknownNumbers(texts: ReportBlockText[], facts: string[]) {
  const known = new Set(
    facts.flatMap((fact) =>
      (fact.match(NUMBER) ?? []).map((n) => n.replaceAll(",", "")),
    ),
  );
  const words = texts.flatMap((t) => [
    t.text ?? "",
    ...(t.items ?? []),
    ...(t.recommendations ?? []).flatMap((r) => [r.title, r.why]),
  ]);
  return [
    ...new Set(
      words.flatMap((text) =>
        (text.match(NUMBER) ?? [])
          .map((n) => n.replaceAll(",", ""))
          .filter((n) => {
            const value = Number(n);
            if (
              Number.isFinite(value) &&
              value <= 10 &&
              Number.isInteger(value)
            )
              return false;
            if (/^(19|20)\d\d$/.test(n)) return false;
            return !known.has(n) && !known.has(String(value));
          }),
      ),
    ),
  ];
}

/** Draws the report from the template and SAM's words, and saves it. */
async function makeReport(input: {
  projectId: string;
  organizationId: string;
  templateId: string;
  title?: string;
  summary?: string;
  texts: unknown;
  reportId?: string;
  createdBy: string;
  createdByUserId: string;
}) {
  const parsed = reportBlockTextSchema
    .array()
    .max(40)
    .safeParse(input.texts ?? []);
  if (!parsed.success)
    throw new AppError(
      "VALIDATION_ERROR",
      `The text slots don't match: ${parsed.error.issues[0]?.message ?? "check the slot list"}. Fill only the slots get_block_report_data lists, by blockId.`,
    );
  const texts = parsed.data;
  const template = await templateBlocks(input.projectId, input.templateId);
  const ids = new Set(slots(template.blocks).map((slot) => slot.blockId));
  const stray = texts
    .filter((text) => !ids.has(text.blockId))
    .map((text) => text.blockId);
  if (stray.length)
    throw new AppError(
      "VALIDATION_ERROR",
      `These blockIds aren't text slots of the template: ${stray.join(", ")}. Fill only the slots get_block_report_data lists.`,
    );
  const ctx = await context({ ...input, texts });
  const resolved = await resolveBlocks(template.blocks, ctx);
  const facts = reportFacts(resolved);
  const unknown = unknownNumbers(texts, facts);
  if (unknown.length)
    throw new AppError(
      "VALIDATION_ERROR",
      `These numbers aren't in the report's data: ${unknown.slice(0, 8).join(", ")}. Use only numbers from the facts get_block_report_data returned, or leave them out.`,
    );
  const shown = resolved.filter(
    (item) =>
      item.resolved.state !== "empty" &&
      item.resolved.state !== "not_connected",
  );
  if (!shown.some((item) => REPORT_BLOCKS[item.block.type].fill === "data"))
    throw new AppError(
      "VALIDATION_ERROR",
      "None of the template's data blocks has data yet, so the report would be empty. Run the tools its blocks read first.",
    );
  const title =
    input.title?.trim() ||
    `${template.name}, ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}`;
  const html = renderReportHtml({
    title,
    kind: template.name,
    ctx,
    blocks: resolved,
    branding: template.branding,
  });
  const summaryText =
    input.summary?.trim() ||
    texts
      .find(
        (t) =>
          t.blockId === template.blocks.find((b) => b.type === "summary")?.id,
      )
      ?.text?.slice(0, 280) ||
    template.description;
  const saved = await ReportService.saveReport({
    projectId: input.projectId,
    organizationId: input.organizationId,
    reportId: input.reportId,
    title,
    summary: summaryText,
    html,
    skill: "block-report",
    templateId: template.id,
    createdBy: input.createdBy,
    createdByUserId: input.createdByUserId,
  });
  return {
    ...saved,
    left_out: blockStates(resolved).filter(
      (b) => b.state === "empty" || b.state === "not_connected",
    ),
  };
}

/** The editor's live preview: unsaved blocks, SAM's slots shown as placeholders. */
async function previewHtml(input: {
  projectId: string;
  organizationId: string;
  blocks: unknown;
  title?: string;
  selected?: string;
  branding?: "waypoint" | "client";
}) {
  const parsed = reportBlockListSchema.safeParse(input.blocks);
  if (!parsed.success)
    throw new AppError("VALIDATION_ERROR", "The block list isn't valid.");
  const ctx = await context({ ...input, preview: true });
  const resolved = await resolveBlocks(parsed.data, ctx);
  return {
    html: renderReportHtml({
      title: input.title?.trim() || "Report preview",
      kind: "Preview",
      ctx,
      blocks: resolved,
      selected: input.selected,
      branding: input.branding,
    }),
    blocks: blockStates(resolved),
  };
}

/**
 * After a project's rank check finishes: each template set to "Every month"
 * makes its report, without SAM's words, once per calendar month. A template
 * whose blocks have no data yet is skipped and tried after the next check.
 */
async function makeMonthlyReports(input: {
  projectId: string;
  organizationId: string;
  userId: string;
}) {
  const templates = await ReportTemplateRepository.listMonthlyTemplates(
    input.projectId,
  );
  if (!templates.length) return;
  const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;
  for (const template of templates) {
    const made = await ReportRepository.hasTemplateReportSince(
      input.projectId,
      template.id,
      monthStart,
    );
    if (made) continue;
    try {
      await makeReport({
        projectId: input.projectId,
        organizationId: input.organizationId,
        templateId: template.id,
        texts: [],
        createdBy: "Waypoint, every month",
        createdByUserId: input.userId,
      });
    } catch (error) {
      console.warn(
        `[monthly-report] ${input.projectId} template=${template.id} skipped: ${error instanceof Error ? error.message.slice(0, 200) : "unknown"}`,
      );
    }
  }
}

export const BlockReportService = {
  getReportData,
  makeReport,
  previewHtml,
  makeMonthlyReports,
};
