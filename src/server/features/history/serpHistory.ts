import { chunkRows, insertRows, runBatch } from "@/db/runBatch";
import {
  localSerpResults,
  serpResults,
  serpSnapshots,
  urlInspections,
} from "@/db/schema";
import type { SerpLiveItem } from "@/server/lib/dataforseo/serp";
import { int, now, num, read, str } from "./fields";

/** One results page: the snapshot and its results are written together. */
export async function keepSerp(
  projectId: string,
  query: {
    keyword: string;
    locationCode?: number;
    locationName?: string;
    languageCode?: string;
    device?: string;
  },
  items: SerpLiveItem[],
) {
  const snapshotId = crypto.randomUUID();
  const results = items.flatMap((item) => {
    const position = int(item.rank_absolute);
    return position === null
      ? []
      : [
          {
            snapshotId,
            position,
            type: item.type,
            domain: str(item.domain),
            url: str(item.url),
            title: str(item.title),
          },
        ];
  });
  await runBatch((tx) => [
    tx.insert(serpSnapshots).values({
      id: snapshotId,
      projectId,
      keyword: query.keyword,
      locationCode: query.locationCode ?? null,
      locationName: query.locationName ?? null,
      languageCode: query.languageCode ?? null,
      device: query.device ?? "desktop",
      capturedAt: now(),
    }),
    ...chunkRows(results).map((chunk) =>
      tx.insert(serpResults).values(chunk).onConflictDoNothing(),
    ),
  ]);
}

export async function keepLocalSerp(
  projectId: string,
  input: {
    keyword: string;
    locationCoordinate?: string;
    locationName?: string;
  },
  items: Record<string, unknown>[],
) {
  const capturedAt = now();
  const area = input.locationName ?? input.locationCoordinate ?? "";
  const rows = items.flatMap((item) => {
    const rank = int(item.rank_absolute ?? item.rank_group);
    return rank === null
      ? []
      : [
          {
            projectId,
            keyword: input.keyword,
            area,
            capturedAt,
            rank,
            cid: str(item.cid),
            title: str(item.title),
            domain: str(item.domain),
            category: str(item.category),
            rating: num(read(item, "rating", "value")),
            reviewCount: int(read(item, "rating", "votes_count")),
          },
        ];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(localSerpResults).values(chunk).onConflictDoNothing(),
  );
}

type IndexStatus = {
  verdict?: string;
  coverageState?: string;
  indexingState?: string;
  pageFetchState?: string;
  robotsTxtState?: string;
  lastCrawlTime?: string;
  googleCanonical?: string;
  userCanonical?: string;
};

export async function keepUrlInspections(
  projectId: string,
  inspections: {
    url: string;
    result: { indexStatusResult?: IndexStatus } | null;
  }[],
) {
  const capturedAt = now();
  const rows = inspections.flatMap(({ url, result }) => {
    const status = result?.indexStatusResult;
    return status
      ? [
          {
            projectId,
            url,
            capturedAt,
            verdict: status.verdict ?? null,
            coverageState: status.coverageState ?? null,
            indexingState: status.indexingState ?? null,
            pageFetchState: status.pageFetchState ?? null,
            robotsTxtState: status.robotsTxtState ?? null,
            lastCrawlTime: status.lastCrawlTime ?? null,
            googleCanonical: status.googleCanonical ?? null,
            userCanonical: status.userCanonical ?? null,
          },
        ]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(urlInspections).values(chunk).onConflictDoNothing(),
  );
}
