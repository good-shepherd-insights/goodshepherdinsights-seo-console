import { insertRows } from "@/db/runBatch";
import {
  aiCitedPages,
  aiMentionSnapshots,
  aiMentions,
  aiResponses,
} from "@/db/schema";
import type {
  LlmAggregatedTotal,
  LlmCrossAggregatedItem,
  LlmMentionItem,
  LlmResponseResult,
  LlmTopPagesItem,
} from "@/server/lib/dataforseoLlmSchemas";
import type { LlmTarget } from "@/server/lib/dataforseo/shared";
import { int, lines, now, type Market } from "./fields";

type PlatformCounts = LlmAggregatedTotal["platform"];
type TargetInput = Market & { target: LlmTarget };

const targetName = (target: LlmTarget) =>
  "domain" in target ? target.domain : target.keyword;

/** One row per AI platform in a platform breakdown. */
function platformRows(counts: PlatformCounts) {
  return (counts ?? []).flatMap((group) =>
    group.key
      ? [
          {
            platform: group.key,
            mentions: int(group.mentions),
            aiSearchVolume: int(group.ai_search_volume),
            impressions: int(group.impressions),
          },
        ]
      : [],
  );
}

async function insertMentionCounts(
  projectId: string,
  market: Market,
  targets: { target: string; counts: PlatformCounts }[],
) {
  const capturedAt = now();
  const rows = targets.flatMap(({ target, counts }) =>
    platformRows(counts).map((row) => ({
      projectId,
      target,
      locationCode: market.locationCode,
      languageCode: market.languageCode,
      capturedAt,
      ...row,
    })),
  );
  await insertRows(rows, (tx, chunk) =>
    tx.insert(aiMentionSnapshots).values(chunk).onConflictDoNothing(),
  );
}

export async function keepAiMentions(
  projectId: string,
  input: TargetInput,
  total: LlmAggregatedTotal,
) {
  await insertMentionCounts(projectId, input, [
    { target: targetName(input.target), counts: total.platform },
  ]);
}

/** A brand and its competitors compared in one call, into the same table. */
export async function keepCrossAiMentions(
  projectId: string,
  input: Market & { groups: { key: string; target: LlmTarget }[] },
  items: LlmCrossAggregatedItem[],
) {
  const targets = new Map(
    input.groups.map((group) => [group.key, targetName(group.target)]),
  );
  await insertMentionCounts(
    projectId,
    input,
    items.flatMap((item) => {
      const target = item.key ? targets.get(item.key) : undefined;
      return target ? [{ target, counts: item.platform }] : [];
    }),
  );
}

export async function keepAiCitedPages(
  projectId: string,
  input: TargetInput,
  items: LlmTopPagesItem[],
) {
  const capturedAt = now();
  const target = targetName(input.target);
  const rows = items.flatMap((item) => {
    const url = item.key;
    return url
      ? platformRows(item.platform).map((row) => ({
          projectId,
          target,
          url,
          locationCode: input.locationCode,
          languageCode: input.languageCode,
          capturedAt,
          ...row,
        }))
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(aiCitedPages).values(chunk).onConflictDoNothing(),
  );
}

export async function keepAiMentionAnswers(
  projectId: string,
  input: TargetInput & { platform: string },
  items: LlmMentionItem[],
) {
  const capturedAt = now();
  const target = targetName(input.target);
  const rows = items.flatMap((item) =>
    item.question
      ? [
          {
            projectId,
            target,
            platform: input.platform,
            question: item.question,
            locationCode: input.locationCode,
            languageCode: input.languageCode,
            capturedAt,
            answer: item.answer ?? null,
            aiSearchVolume: int(item.ai_search_volume),
            sourceUrls: lines((item.sources ?? []).map((source) => source.url)),
            firstResponseAt: item.first_response_at ?? null,
            lastResponseAt: item.last_response_at ?? null,
          },
        ]
      : [],
  );
  await insertRows(rows, (tx, chunk) =>
    tx.insert(aiMentions).values(chunk).onConflictDoNothing(),
  );
}

export async function keepAiResponse(
  projectId: string,
  input: { userPrompt: string; modelName: string },
  result: LlmResponseResult,
) {
  const sections = (result.items ?? []).flatMap((item) => item.sections ?? []);
  const row = {
    projectId,
    model: result.model_name ?? input.modelName,
    prompt: input.userPrompt,
    capturedAt: now(),
    answer:
      sections
        .flatMap((section) => (section.text ? [section.text] : []))
        .join("\n\n") || null,
    citedUrls: lines(
      sections.flatMap((section) =>
        (section.annotations ?? []).map((note) => note.url),
      ),
    ),
    fanOutQueries: lines(result.fan_out_queries ?? []),
    webSearch: result.web_search ?? null,
  };
  await insertRows([row], (tx, chunk) =>
    tx.insert(aiResponses).values(chunk).onConflictDoNothing(),
  );
}
