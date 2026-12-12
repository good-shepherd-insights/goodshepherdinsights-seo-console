import { sortBy } from "remeda";
import { ActionPlanRepository } from "@/server/features/action-plan/ActionPlanRepository";
import { AuditRepository } from "@/server/features/audit/repositories/AuditRepository";
import { DashboardToolRunService } from "@/server/features/dashboard/services/DashboardToolRunService";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import type { ActionPlan } from "@/shared/action-plan";
import { AuditStatus } from "@/shared/audit-status";

/*
 * "SAM suggests" on the Reports and Report templates pages: a few reports (or
 * templates) worth making, each from a run this project already has, with the
 * reason in that run's own numbers. Reads stored runs only: no provider call,
 * no model call, nothing billed.
 */

type SamSuggestion = {
  key: string;
  title: string;
  reason: string;
  /** What SAM is asked when the suggestion is picked. */
  prompt: string;
};

type Kind = "report" | "template";

const SUGGESTION_LIMIT = 3;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const month = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

async function latestRank(projectId: string) {
  const configs = await RankTrackingRepository.getConfigsForProject(projectId);
  const runs = await Promise.all(
    configs.map(async (config) => ({
      config,
      run: await RankTrackingRepository.getLatestRunForConfig(config.id),
    })),
  );
  return (
    sortBy(
      runs.flatMap(({ config, run }) =>
        run?.status === "completed" && run.completedAt
          ? [{ domain: config.domain, run, completedAt: run.completedAt }]
          : [],
      ),
      [(entry) => entry.completedAt, "desc"],
    )[0] ?? null
  );
}

async function latestAudit(projectId: string) {
  const audits = await AuditRepository.getAuditsByProject(projectId);
  return (
    audits.find(
      (audit) => audit.status === AuditStatus.Completed && audit.completedAt,
    ) ?? null
  );
}

async function savedPlan(projectId: string) {
  const [newest] = await SavedResultRepository.listByKind(
    projectId,
    "action_plan",
  );
  if (!newest) return null;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written only by ActionPlanService.buildPlan
  const plan = newest.payload as ActionPlan;
  return { steps: plan.steps.length, savedAt: newest.fetchedAt };
}

const quiet = <T>(read: Promise<T>) => read.catch(() => null);

async function suggest(
  projectId: string,
  kind: Kind,
): Promise<SamSuggestion[]> {
  const [rank, audit, local, ai, plan, done] = await Promise.all([
    quiet(latestRank(projectId)),
    quiet(latestAudit(projectId)),
    quiet(DashboardToolRunService.getLatestLocalSeo(projectId)),
    quiet(ActionPlanRepository.getLatestAiRun(projectId)),
    quiet(savedPlan(projectId)),
    quiet(ActionPlanRepository.listDone(projectId)),
  ]);
  const report = kind === "report";
  const out: (SamSuggestion & { at: string })[] = [];

  if (rank) {
    const checked = rank.run.keywordsChecked;
    out.push({
      key: "rankings",
      at: rank.completedAt,
      title: report
        ? `Rankings: ${month(rank.completedAt)}`
        : "Monthly rankings update",
      reason: `Rank tracking checked ${plural(checked, "keyword")} for ${rank.domain} on ${day(rank.completedAt)}.`,
      prompt: report
        ? `Make a report of my rankings from my latest rank tracking check (${rank.domain}, ${day(rank.completedAt)}): what moved, what to do next. Use a block template (list_report_templates, or save one with save_report_template), then get_block_report_data and make_block_report.`
        : "Make a report template for a monthly rankings update: rankings first, what moved and why, then next steps. Lay it out as report blocks (list_report_blocks) and save it with save_report_template.",
    });
  }
  if (audit?.completedAt) {
    out.push({
      key: "audit",
      at: audit.completedAt,
      title: report
        ? "Site audit summary for a client"
        : "Site audit for a client",
      reason: report
        ? `From your ${day(audit.completedAt)} audit of ${plural(audit.pagesCrawled, "page")}, in plain words.`
        : `Turns your ${day(audit.completedAt)} site audit into plain words: what’s broken, why it matters, what to fix first.`,
      prompt: report
        ? `Make a plain-words site audit summary for a client from my latest site audit (${day(audit.completedAt)}): what’s broken, why it matters, what to fix first. Use a block template (list_report_templates, or save one with save_report_template), then get_block_report_data and make_block_report.`
        : "Make a report template for a site audit summary for a client who isn’t technical: what’s broken, why it matters, what to fix first. Lay it out as report blocks (list_report_blocks) and save it with save_report_template.",
    });
  }
  if (local) {
    const searches = local.keywords.length;
    out.push({
      key: "maps",
      at: local.completedAt,
      title: report ? `Google Maps: ${local.title}` : "Google Maps check-in",
      reason: report
        ? `Your ${day(local.completedAt)} check of ${plural(searches, "search", "searches")} around ${local.address || local.title}.`
        : `Your ${plural(searches, "tracked Google Maps search", "tracked Google Maps searches")}, with the change since your last check.`,
      prompt: report
        ? `Make a report of my Google Maps visibility from my latest Local SEO check (${local.title}, ${day(local.completedAt)}). Use a block template (list_report_templates, or save one with save_report_template), then get_block_report_data and make_block_report.`
        : "Make a report template for a Google Maps check-in: each tracked search, where I show, and the change since the last check. Lay it out as report blocks (list_report_blocks) and save it with save_report_template.",
    });
  }
  if (plan) {
    const doneCount = done?.length ?? 0;
    out.push({
      key: "plan",
      at: plan.savedAt,
      title: "Action plan check-in",
      reason: `${doneCount} of your ${plural(plan.steps, "action plan step")} done, and what moved in your numbers since ${day(plan.savedAt)}.`,
      prompt: report
        ? "Make an action plan check-in report: which steps are done, what moved in my numbers since the plan was made, and the next step. Use a block template (list_report_templates, or save one with save_report_template), then get_block_report_data and make_block_report."
        : "Make a report template for an action plan check-in: steps done, what moved in the numbers since, and the next step. Lay it out as report blocks (list_report_blocks) and save it with save_report_template.",
    });
  }
  if (ai?.completedAt) {
    out.push({
      key: "ai",
      at: ai.completedAt,
      title: report
        ? `AI answers: ${month(ai.completedAt)}`
        : "AI visibility update",
      reason: `Your ${day(ai.completedAt)} AI visibility check read ${plural(ai.observations.length, "answer")}.`,
      prompt: report
        ? `Make a report of how AI assistants mention my business from my latest AI visibility check (${day(ai.completedAt)}). Use a block template (list_report_templates, or save one with save_report_template), then get_block_report_data and make_block_report.`
        : "Make a report template for an AI visibility update: where AI assistants mention my business, who they mention instead, and what to do. Lay it out as report blocks (list_report_blocks) and save it with save_report_template.",
    });
  }

  return sortBy(out, [(entry) => entry.at, "desc"])
    .slice(0, SUGGESTION_LIMIT)
    .map(({ at: _at, ...suggestion }) => suggestion);
}

export const SamSuggestionService = { suggest };
