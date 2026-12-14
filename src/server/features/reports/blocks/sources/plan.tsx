import { ActionPlanRepository } from "@/server/features/action-plan/ActionPlanRepository";
import {
  day,
  daysBetween,
  fullDay,
  num,
} from "@/server/features/reports/blocks/format";
import {
  Legend,
  STATUS_COLORS,
  STATUS_LEGEND,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";
import type { ActionPlan, ActionPlanStatus } from "@/shared/action-plan";
import type { ReportBlock } from "@/shared/report-blocks";

/*
 * Action Plan blocks: the newest saved plan (domain_results kind action_plan)
 * and its done marks (action_plan_steps). Recommendations use the plan's
 * steps in order when SAM has not written its own.
 */

type Plan = ActionPlan & { savedAt: string };

export async function readPlan(ctx: ReportContext) {
  return ctx.once("plan", async () => {
    const [newest] = await SavedResultRepository.listByKind(
      ctx.project.id,
      "action_plan",
    );
    if (!newest) return null;
    const plan = {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written only by ActionPlanService.buildPlan
      ...(newest.payload as ActionPlan),
      savedAt: newest.fetchedAt,
    } as Plan;
    const done = await ActionPlanRepository.listDone(ctx.project.id);
    return { plan, done: new Map(done.map((d) => [d.stepKey, d.doneAt])) };
  });
}

/** Plan text marks numbers to stress with **double asterisks**. */
function Stressed({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*)/)
        .map((part, i) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <b key={i}>{part.slice(2, -2)}</b>
          ) : (
            part
          ),
        )}
    </>
  );
}

export const plain = (text: string) => text.replaceAll("**", "");

const NO_PLAN = "No action plan yet. Make one on the Action plan page.";

function planBase(plan: Plan, ctx: ReportContext, doneCount: number): Resolved {
  return {
    state: daysBetween(plan.savedAt, ctx.now) > 35 ? "stale" : "ready",
    date: plan.savedAt,
    method: {
      label: "Action plan",
      detail: `Built from your saved results · ${fullDay(plan.savedAt)}`,
    },
    facts: [
      `Action plan of ${fullDay(plan.savedAt)}: ${plan.steps.length} steps, ${doneCount} done.`,
      ...plan.steps.map(
        (step, i) =>
          `Step ${i + 1}: ${step.title}. Why: ${plain(step.why)} Who: ${step.who}.`,
      ),
      ...plan.standing.map((row) => `${row.label}: ${plain(row.text)}`),
    ],
  };
}

export async function planProgress(_block: ReportBlock, ctx: ReportContext) {
  const read = await readPlan(ctx);
  if (!read) return empty(NO_PLAN);
  const done = read.plan.steps.filter((step) => read.done.has(step.key)).length;
  const total = read.plan.steps.length;
  return {
    ...planBase(read.plan, ctx, done),
    title: "Progress",
    caption: `Action plan of ${day(read.plan.savedAt)}`,
    headline: [{ value: `${done} of ${total}`, label: "plan steps done" }],
    body: (
      <div className="prog">
        <b>
          {num(done)} of {num(total)}
        </b>{" "}
        steps done
        <span className="trk">
          <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
      </div>
    ),
  } satisfies Resolved;
}

export async function planSteps(block: ReportBlock, ctx: ReportContext) {
  const read = await readPlan(ctx);
  if (!read) return empty(NO_PLAN);
  const steps = read.plan.steps.slice(0, block.options?.limit ?? 6);
  const done = read.plan.steps.filter((step) => read.done.has(step.key)).length;
  return {
    ...planBase(read.plan, ctx, done),
    title: "Steps",
    caption: `${num(done)} of ${num(read.plan.steps.length)} done`,
    splits: true,
    body: (
      <ol className="steps">
        {steps.map((step, i) => (
          <li
            key={step.key}
            className={read.done.has(step.key) ? "done" : undefined}
          >
            <span className="num">{i + 1}</span>
            <div>
              <h4>{step.title}</h4>
              <p>
                Why: <Stressed text={step.why} />
              </p>
              <p className="m">
                Who: {step.who} · Track on: {step.track}
                {read.done.has(step.key)
                  ? ` · Done ${day(read.done.get(step.key))}`
                  : ""}
              </p>
            </div>
          </li>
        ))}
      </ol>
    ),
  } satisfies Resolved;
}

const STANDING_COLOR: Record<ActionPlanStatus, string> = {
  close: STATUS_COLORS.good,
  room: STATUS_COLORS.room,
  opportunity: STATUS_COLORS.room,
  fix: STATUS_COLORS.fix,
};

export async function planStanding(_block: ReportBlock, ctx: ReportContext) {
  const read = await readPlan(ctx);
  if (!read) return empty(NO_PLAN);
  if (read.plan.standing.length === 0)
    return empty("The plan has no starting point yet.");
  const done = read.plan.steps.filter((step) => read.done.has(step.key)).length;
  return {
    ...planBase(read.plan, ctx, done),
    title: "Starting point",
    caption: `When the plan was made, ${day(read.plan.savedAt)}`,
    body: (
      <>
        <div className="stand">
          {read.plan.standing.map((row) => (
            <div key={row.key} className="st2">
              <span className="l">
                <i
                  className="dot"
                  style={{ background: STANDING_COLOR[row.status] }}
                />
                {row.label}
              </span>
              <p>
                <Stressed text={row.text} />
              </p>
              <span className="m">{row.source}</span>
            </div>
          ))}
        </div>
        <Legend items={STATUS_LEGEND} dots />
      </>
    ),
  } satisfies Resolved;
}

const PRIORITY = {
  fix: { label: "Fix first", color: STATUS_COLORS.fix },
  next: { label: "Next", color: STATUS_COLORS.room },
  later: { label: "Later", color: STATUS_COLORS.good },
} as const;

/** SAM's recommendations when given; otherwise the plan's open steps in order. */
export async function recommendations(block: ReportBlock, ctx: ReportContext) {
  const limit = block.options?.limit ?? 3;
  const written = ctx.texts.get(block.id)?.recommendations;
  const read = await readPlan(ctx);
  const priorities = ["fix", "next", "later"] as const;
  const rows =
    written && written.length > 0
      ? written.slice(0, limit).map((rec) => ({
          priority: rec.priority,
          title: rec.title,
          why: rec.why,
          from: "Words by SAM",
          who: rec.who ?? null,
        }))
      : (read?.plan.steps ?? [])
          .map((step, index) => ({ step, index }))
          .filter(({ step }) => !read?.done.has(step.key))
          .slice(0, limit)
          .map(({ step, index }, i) => ({
            priority: priorities[Math.min(i, 2)] ?? "later",
            title: step.title,
            why: plain(step.why),
            from: `Action plan step ${index + 1}`,
            who: step.who,
          }));
  if (rows.length === 0) {
    return empty(
      ctx.preview
        ? `SAM writes up to ${limit} recommendations here from the report's numbers${block.prompt ? `: ${block.prompt}` : "."}`
        : NO_PLAN,
    );
  }
  return {
    state: "ready",
    title: "Recommendations",
    splits: true,
    method: read
      ? {
          label: "Next steps",
          detail: `Action plan · ${fullDay(read.plan.savedAt)}`,
        }
      : undefined,
    body: (
      <div className="recs">
        {rows.map((row) => (
          <div className="rec" key={row.title}>
            <span className="p">
              <i
                className="dot"
                style={{ background: PRIORITY[row.priority].color }}
              />
              {PRIORITY[row.priority].label}
            </span>
            <div>
              <h4>{row.title}</h4>
              <p>{row.why}</p>
            </div>
            <span className="m">
              {row.from}
              {row.who ? ` · Who does it: ${row.who}` : ""}
            </span>
          </div>
        ))}
      </div>
    ),
  } satisfies Resolved;
}
