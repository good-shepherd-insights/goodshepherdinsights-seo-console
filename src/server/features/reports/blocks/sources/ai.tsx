import { sortBy } from "remeda";
import { AiVisibilityService } from "@/server/features/ai-visibility/services/AiVisibilityService";
import type { ChartResult } from "@/server/features/reports/blocks/chartData";
import {
  daysBetween,
  fullDay,
  num,
  pct,
} from "@/server/features/reports/blocks/format";
import {
  Donut,
  Heatmap,
  OTHERS_COLOR,
  SERIES_COLORS,
  Table,
  Tiles,
  type Tile,
} from "@/server/features/reports/blocks/kit";
import {
  empty,
  type ReportContext,
  type Resolved,
} from "@/server/features/reports/blocks/types";
import { AI_ENGINE_LABELS, type AiEngine } from "@/shared/ai-visibility";
import type { ReportBlock } from "@/shared/report-blocks";
import {
  aiPageResultsSchema,
  aiSourcesSchema,
} from "@/types/schemas/ai-visibility";

/*
 * AI visibility blocks: the newest stored AI visibility run (the questions,
 * each tool's answer, who it named and cited). Nothing is asked or billed.
 */

const NO_AI =
  "No AI visibility check yet. Pick questions to track and Waypoint asks the AI tools.";
const STALE_DAYS = 45;

async function readAi(ctx: ReportContext) {
  return ctx.once("ai", async () => {
    try {
      const results = await AiVisibilityService.getPageResults(
        aiPageResultsSchema.parse({ projectId: ctx.project.id }),
      );
      const answered = results.rows.filter(
        (row) => row.answerStatus === "answered",
      );
      if (!results.run || answered.length === 0) return null;
      return { results, answered };
    } catch (error) {
      console.error("report-block.ai failed:", error);
      return null;
    }
  });
}

type AiData = NonNullable<Awaited<ReturnType<typeof readAi>>>;

const namesYou = (row: AiData["answered"][number]) =>
  row.brands.some((brand) => brand.own && brand.mentioned);
const citesYou = (row: AiData["answered"][number]) =>
  row.brands.some((brand) => brand.own && brand.cited);

function base(data: AiData, ctx: ReportContext): Resolved {
  const at =
    data.results.run?.completedAt ?? data.results.run?.createdAt ?? ctx.now;
  const named = data.answered.filter(namesYou).length;
  const cited = data.answered.filter(citesYou).length;
  const rivals = sortBy(
    data.results.summaries.filter((s) => !s.own && s.mentions > 0),
    [(s) => s.mentions, "desc"],
  ).slice(0, 5);
  return {
    state: daysBetween(at, ctx.now) > STALE_DAYS ? "stale" : "ready",
    date: at,
    facts: [
      `AI visibility check of ${fullDay(at)}: ${data.answered.length} answers from AI tools to the tracked questions.`,
      `Answers naming you: ${named} of ${data.answered.length}. Answers linking to your site: ${cited}.`,
      ...rivals.map(
        (s) => `${s.name} was named in ${s.mentions} of ${s.answers} answers.`,
      ),
    ],
    headline: [
      {
        value: `${named} of ${data.answered.length}`,
        label: "AI answers name you",
      },
    ],
    method: {
      label: "AI visibility",
      detail: `AI visibility check · ${fullDay(at)}`,
    },
  };
}

async function withAi(
  ctx: ReportContext,
  draw: (data: AiData, resolved: Resolved) => Resolved | Promise<Resolved>,
): Promise<Resolved> {
  const data = await readAi(ctx);
  if (!data) return empty(NO_AI);
  return draw(data, base(data, ctx));
}

export function aiKpis(block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, (data, resolved) => {
    const total = data.answered.length;
    const named = data.answered.filter(namesYou).length;
    const cited = data.answered.filter(citesYou).length;
    const prompts = new Set(data.answered.map((row) => row.promptId)).size;
    const tools = new Set(data.answered.map((row) => row.engine)).size;
    const all: Record<string, Tile> = {
      named: {
        label: "Answers naming you",
        value: num(named),
        unit: `of ${total}`,
      },
      share: {
        label: "Named in",
        value: pct(named / total, 0),
        unit: "of answers",
      },
      cited: {
        label: "Answers linking to you",
        value: num(cited),
        unit: `of ${total}`,
      },
      prompts: {
        label: "Questions asked",
        value: num(prompts),
        unit: `to ${tools} ${tools === 1 ? "tool" : "tools"}`,
      },
    };
    const keys = block.options?.tiles?.length
      ? block.options.tiles
      : ["named", "share", "cited", "prompts"];
    const tiles = keys.flatMap((key) => (all[key] ? [all[key]] : []));
    return { ...resolved, bare: !block.title, body: <Tiles tiles={tiles} /> };
  });
}

function matrix(data: AiData, limit: number) {
  const engines = [
    ...new Set(data.answered.map((row) => row.engine)),
  ] as AiEngine[];
  const prompts = [
    ...new Map(
      data.answered.map((row) => [row.promptId, row.prompt]),
    ).entries(),
  ].slice(0, limit);
  const cells = prompts.map(([id]) =>
    engines.map((engine) => {
      const row = data.answered.find(
        (r) => r.promptId === id && r.engine === engine,
      );
      return row ? (namesYou(row) ? 1 : 0) : null;
    }),
  );
  return {
    label: "AI answers naming you, by question and tool",
    rows: prompts.map(([, text]) => text),
    columns: engines.map((engine) => AI_ENGINE_LABELS[engine]),
    cells,
    max: 1,
  };
}

export function aiMatrix(block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, (data, resolved) => ({
    ...resolved,
    title: "Which AI tools name you",
    caption: "1 = named you, 0 = didn't",
    body: <Heatmap {...matrix(data, block.options?.limit ?? 10)} />,
  }));
}

function shareParts(data: AiData, ctx: ReportContext) {
  const ranked = sortBy(
    data.results.summaries.filter((s) => s.mentions > 0),
    [(s) => s.mentions, "desc"],
  );
  const own = ranked.find((s) => s.own);
  const rivals = ranked.filter((s) => !s.own);
  const shown = rivals.slice(0, 3);
  const rest = rivals.slice(3).reduce((sum, s) => sum + s.mentions, 0);
  return [
    ...(own
      ? [{ label: ctx.brandName, value: own.mentions, color: SERIES_COLORS[0] }]
      : []),
    ...shown.map((s, i) => ({
      label: s.name,
      value: s.mentions,
      color: SERIES_COLORS[i + 1] ?? OTHERS_COLOR,
    })),
    ...(rest > 0
      ? [{ label: "Others", value: rest, color: OTHERS_COLOR }]
      : []),
  ];
}

export function aiShare(_block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, (data, resolved) => {
    const parts = shareParts(data, ctx);
    if (parts.length === 0)
      return empty("No business was named in the AI answers.");
    return {
      ...resolved,
      title: "Who AI tools name",
      caption: "Share of mentions",
      body: <Donut label="Share of mentions" parts={parts} />,
    };
  });
}

export function aiSources(block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, async (data, resolved) => {
    const sources = await ctx.once("ai:sources", () =>
      AiVisibilityService.getSources(
        aiSourcesSchema.parse({
          projectId: ctx.project.id,
          runId: data.results.runId,
          groupBy: "domain",
          limit: 50,
        }),
      ),
    );
    const rows = sortBy(sources.rows, [(row) => row.answerCount, "desc"]).slice(
      0,
      block.options?.limit ?? 10,
    );
    if (rows.length === 0) return empty("The AI answers linked to no sites.");
    const word = { own: "You", competitor: "Competitor", other: "" } as const;
    return {
      ...resolved,
      title: "Sites AI tools link to",
      caption: "Most linked first",
      body: (
        <Table
          rows={rows}
          me={(row) => row.ownership === "own"}
          columns={[
            { header: "Site", cell: (row) => row.domain },
            { header: "", cell: (row) => word[row.ownership] },
            {
              header: "Answers",
              right: true,
              cell: (row) => <b>{num(row.answerCount)}</b>,
            },
          ]}
        />
      ),
    };
  });
}

export function aiAnswer(_block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, async (data, resolved) => {
    const row = data.answered.find(namesYou) ?? data.answered[0];
    if (!row) return empty(NO_AI);
    const answer = await AiVisibilityService.getAnswer({
      projectId: ctx.project.id,
      observationId: row.id,
    });
    const text = (answer.answerText ?? "").replace(/\s+/g, " ").trim();
    if (!text) return empty("This AI answer has no text.");
    const excerpt =
      text.length > 700 ? `${text.slice(0, 700).replace(/\s\S*$/, "")}…` : text;
    return {
      ...resolved,
      title: `What ${AI_ENGINE_LABELS[row.engine]} said`,
      caption: `"${row.prompt}"`,
      body: <p className="ans">{excerpt}</p>,
    };
  });
}

export function promptTable(block: ReportBlock, ctx: ReportContext) {
  return withAi(ctx, (data, resolved) => {
    const byPrompt = new Map<
      string,
      { prompt: string; topic: string; asked: number; named: number }
    >();
    for (const row of data.answered) {
      const entry = byPrompt.get(row.promptId) ?? {
        prompt: row.prompt,
        topic: row.topic,
        asked: 0,
        named: 0,
      };
      entry.asked += 1;
      if (namesYou(row)) entry.named += 1;
      byPrompt.set(row.promptId, entry);
    }
    const rows = sortBy(
      [...byPrompt.values()],
      [(r) => r.named, "asc"],
      [(r) => r.prompt, "asc"],
    );
    const limit = block.options?.limit ?? 15;
    return {
      ...resolved,
      title: "Questions people ask AI tools",
      caption: "Least named first",
      splits: true,
      state: rows.length > limit ? "partial" : resolved.state,
      partial:
        rows.length > limit ? `Showing ${limit} of ${rows.length}.` : undefined,
      body: (
        <Table
          rows={rows.slice(0, limit)}
          columns={[
            { header: "Question", cell: (r) => r.prompt },
            { header: "Topic", cell: (r) => r.topic },
            {
              header: "Tools naming you",
              right: true,
              cell: (r) => <b>{`${r.named} of ${r.asked}`}</b>,
            },
          ]}
        />
      ),
    };
  });
}

/** Chart kit: who AI names (share), or the question-by-tool matrix. */
export async function aiChart(
  ctx: ReportContext,
  metric: "share" | "matrix",
): Promise<ChartResult> {
  const data = await readAi(ctx);
  if (!data) return empty(NO_AI);
  const resolved = base(data, ctx);
  if (metric === "matrix")
    return { resolved, data: { shape: "matrix", ...matrix(data, 10) } };
  const parts = shareParts(data, ctx);
  if (parts.length === 0)
    return empty("No business was named in the AI answers.");
  return {
    resolved,
    data: { shape: "parts", rows: [{ label: "Mentions", parts }] },
  };
}
