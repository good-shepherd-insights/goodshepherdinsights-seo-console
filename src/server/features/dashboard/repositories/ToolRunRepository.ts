import { and, asc, desc, eq } from "drizzle-orm";
import { sortBy } from "remeda";
import { z } from "zod";
import { db } from "@/db";
import { backlinkSnapshots } from "@/db/schema";
import { SavedResultRepository } from "@/server/features/saved-results/SavedResultRepository";

type ToolRunTool = "keyword_research" | "domain_overview" | "backlinks";

/** One of a run's top rows: a keyword, or a referring domain for backlinks. */
type ToolRunRow = {
  label: string;
  searchVolume: number | null;
  cpc: number | null;
  keywordDifficulty: number | null;
  intent: string | null;
  rank: number | null;
  traffic: number | null;
  backlinks: number | null;
  spamScore: number | null;
};

type ToolRun = {
  tool: ToolRunTool;
  target: string;
  scope: string | null;
  locationCode: number | null;
  locationName: string | null;
  resultCount: number | null;
  organicTraffic: number | null;
  organicKeywords: number | null;
  ranAt: string;
  rows: ToolRunRow[];
};

// The dashboard shows the top rows of each tool's latest run.
const TOP_ROWS = 5;

const hostKey = (domain: string) =>
  domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");

const emptyRow: ToolRunRow = {
  label: "",
  searchVolume: null,
  cpc: null,
  keywordDifficulty: null,
  intent: null,
  rank: null,
  traffic: null,
  backlinks: null,
  spamScore: null,
};

const num = z
  .number()
  .nullish()
  .transform((value) => value ?? null);

const researchPayload = z.object({
  rows: z.array(
    z.object({
      keyword: z.string(),
      searchVolume: num,
      cpc: num,
      keywordDifficulty: num,
      intent: z
        .string()
        .nullish()
        .transform((value) => value ?? null),
    }),
  ),
});
const overviewPayload = z.object({
  organicTraffic: num,
  organicKeywords: num,
});
const keywordsPagePayload = z.object({
  page: z.number().optional(),
  keywords: z.array(
    z.object({
      keyword: z.string(),
      position: num,
      searchVolume: num,
      traffic: num,
    }),
  ),
});
const backlinksPayload = z.object({
  displayTarget: z.string().optional(),
  scope: z.string().nullish(),
});
const referringPayload = z.object({
  page: z.number().optional(),
  rows: z.array(
    z.object({
      domain: z.string().nullish(),
      backlinks: num,
      rank: num,
      spamScore: num,
    }),
  ),
});

type Stored = Awaited<ReturnType<typeof SavedResultRepository.listByKind>>;

/** The newest stored result per target that parses, newest first. */
function newestPerTarget<T>(rows: Stored, schema: z.ZodType<T>) {
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const key = hostKey(row.target);
    const parsed = schema.safeParse(row.payload);
    if (seen.has(key) || !parsed.success) return [];
    seen.add(key);
    return [{ ...row, data: parsed.data }];
  });
}

/** The newest first page of a list for this target, if one is stored. */
function firstPageFor<T extends { page?: number }>(
  rows: Stored,
  schema: z.ZodType<T>,
  target: string,
) {
  for (const row of rows) {
    if (hostKey(row.target) !== hostKey(target)) continue;
    const parsed = schema.safeParse(row.payload);
    if (parsed.success && (parsed.data.page ?? 1) === 1) return parsed.data;
  }
  return null;
}

/**
 * The project's runs of one tool, newest first, each with its top rows. Read
 * from the results the tool pages saved, so the dashboard and the tools agree.
 */
async function listRuns(projectId: string, tool: ToolRunTool) {
  const list = (kind: string) =>
    SavedResultRepository.listByKind(projectId, kind);
  if (tool === "keyword_research") {
    return newestPerTarget(await list("keyword_research"), researchPayload).map(
      (row): ToolRun => ({
        tool,
        target: row.target,
        scope: null,
        locationCode: row.locationCode,
        locationName: row.locationName,
        resultCount: row.data.rows.length,
        organicTraffic: null,
        organicKeywords: null,
        ranAt: row.fetchedAt,
        rows: sortBy(row.data.rows, [
          (entry) => entry.searchVolume ?? -1,
          "desc",
        ])
          .slice(0, TOP_ROWS)
          .map((entry) => ({
            ...emptyRow,
            label: entry.keyword,
            searchVolume: entry.searchVolume,
            cpc: entry.cpc,
            keywordDifficulty: entry.keywordDifficulty,
            intent: entry.intent,
          })),
      }),
    );
  }
  if (tool === "domain_overview") {
    const [overviews, keywordPages] = await Promise.all([
      list("overview"),
      list("keywords"),
    ]);
    return newestPerTarget(overviews, overviewPayload).map((row): ToolRun => {
      const page = firstPageFor(keywordPages, keywordsPagePayload, row.target);
      return {
        tool,
        target: row.target,
        scope: null,
        locationCode: row.locationCode,
        locationName: row.locationName,
        resultCount: null,
        organicTraffic: row.data.organicTraffic,
        organicKeywords: row.data.organicKeywords,
        ranAt: row.fetchedAt,
        rows: page
          ? sortBy(page.keywords, [(entry) => entry.traffic ?? -1, "desc"])
              .slice(0, TOP_ROWS)
              .map((entry) => ({
                ...emptyRow,
                label: entry.keyword,
                rank: entry.position,
                searchVolume: entry.searchVolume,
                traffic: entry.traffic,
              }))
          : [],
      };
    });
  }
  const [overviews, referring] = await Promise.all([
    list("backlinks_overview"),
    list("referring_domains"),
  ]);
  return newestPerTarget(overviews, backlinksPayload).map((row): ToolRun => {
    const page = firstPageFor(referring, referringPayload, row.target);
    return {
      tool,
      target: row.data.displayTarget ?? row.target,
      scope: row.data.scope ?? null,
      locationCode: null,
      locationName: null,
      resultCount: null,
      organicTraffic: null,
      organicKeywords: null,
      ranAt: row.fetchedAt,
      rows: page
        ? sortBy(
            page.rows.filter((entry) => entry.domain),
            [(entry) => entry.backlinks ?? -1, "desc"],
          )
            .slice(0, TOP_ROWS)
            .map((entry) => ({
              ...emptyRow,
              label: entry.domain ?? "",
              backlinks: entry.backlinks,
              rank: entry.rank,
              spamScore: entry.spamScore,
            }))
        : [],
    };
  });
}

async function saveBacklinkSnapshot(
  snapshot: Omit<typeof backlinkSnapshots.$inferInsert, "id" | "capturedAt">,
) {
  await db
    .insert(backlinkSnapshots)
    .values({ ...snapshot, capturedAt: new Date().toISOString() });
}

/** The latest backlink counts stored for this project and domain. */
async function getLatestBacklinkSnapshot(projectId: string, domain: string) {
  const [row] = await db
    .select()
    .from(backlinkSnapshots)
    .where(
      and(
        eq(backlinkSnapshots.projectId, projectId),
        eq(backlinkSnapshots.domain, domain),
      ),
    )
    .orderBy(desc(backlinkSnapshots.capturedAt), desc(backlinkSnapshots.id))
    .limit(1);
  return row ?? null;
}

/** Every backlink count stored for this project and domain, oldest first. */
async function listBacklinkSnapshots(projectId: string, domain: string) {
  return db
    .select({
      backlinks: backlinkSnapshots.backlinks,
      referringDomains: backlinkSnapshots.referringDomains,
      capturedAt: backlinkSnapshots.capturedAt,
    })
    .from(backlinkSnapshots)
    .where(
      and(
        eq(backlinkSnapshots.projectId, projectId),
        eq(backlinkSnapshots.domain, domain),
      ),
    )
    .orderBy(asc(backlinkSnapshots.capturedAt));
}

export const ToolRunRepository = {
  listBacklinkSnapshots,
  listRuns,
  saveBacklinkSnapshot,
  getLatestBacklinkSnapshot,
};
