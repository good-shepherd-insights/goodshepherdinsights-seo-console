import { sql } from "drizzle-orm";
import { uniqueBy } from "remeda";
import { insertRows } from "@/db/runBatch";
import {
  backlinkHistory,
  backlinkPages,
  backlinks,
  referringDomains,
} from "@/db/schema";
import type {
  BacklinksItem,
  ReferringDomainItem,
} from "@/server/lib/dataforseo/backlinks";
import { bool, int, now, str } from "./fields";

type Target = { target: string };

export async function keepBacklinks(
  projectId: string,
  input: Target,
  page: { items: BacklinksItem[] },
) {
  const capturedAt = now();
  const rows = page.items.flatMap((item) =>
    item.url_from && item.url_to
      ? [
          {
            projectId,
            target: input.target,
            urlFrom: item.url_from,
            urlTo: item.url_to,
            domainFrom: str(item.domain_from),
            anchor: str(item.anchor),
            dofollow: bool(item.dofollow),
            domainFromRank: int(item.domain_from_rank),
            pageFromRank: int(item.page_from_rank),
            spamScore: int(
              item.backlink_spam_score ?? item.backlinks_spam_score,
            ),
            firstSeen: str(item.first_seen),
            lastSeen: str(item.last_seen),
            lostDate: str(item.lost_date),
            isLost: bool(item.is_lost),
            capturedAt,
          },
        ]
      : [],
  );
  await insertRows(rows, (tx, chunk) =>
    tx.insert(backlinks).values(chunk).onConflictDoNothing(),
  );
}

export async function keepReferringDomains(
  projectId: string,
  input: Target,
  page: { items: ReferringDomainItem[] },
) {
  const capturedAt = now();
  const rows = page.items.flatMap((item) =>
    item.domain
      ? [
          {
            projectId,
            target: input.target,
            domain: item.domain,
            backlinks: int(item.backlinks),
            rank: int(item.rank),
            spamScore: int(item.backlinks_spam_score),
            firstSeen: str(item.first_seen),
            capturedAt,
          },
        ]
      : [],
  );
  await insertRows(rows, (tx, chunk) =>
    tx.insert(referringDomains).values(chunk).onConflictDoNothing(),
  );
}

export async function keepBacklinkPages(
  projectId: string,
  input: Target,
  page: { items: Record<string, unknown>[] },
) {
  const capturedAt = now();
  const rows = page.items.flatMap((item) => {
    const url = str(item.page) ?? str(item.url);
    return url
      ? [
          {
            projectId,
            target: input.target,
            url,
            capturedAt,
            backlinks: int(item.backlinks),
            referringDomains: int(item.referring_domains),
            rank: int(item.rank),
            brokenBacklinks: int(item.broken_backlinks),
          },
        ]
      : [];
  });
  await insertRows(rows, (tx, chunk) =>
    tx.insert(backlinkPages).values(chunk).onConflictDoNothing(),
  );
}

/** One row per month: a later report of a month replaces it. */
export async function keepBacklinkHistory(
  projectId: string,
  input: Target,
  items: Record<string, unknown>[],
) {
  const capturedAt = now();
  const rows = items.flatMap((item) => {
    const month = str(item.date)?.slice(0, 7);
    return month
      ? [
          {
            projectId,
            target: input.target,
            month,
            rank: int(item.rank),
            backlinks: int(item.backlinks),
            referringDomains: int(item.referring_domains),
            newBacklinks: int(item.new_backlinks),
            lostBacklinks: int(item.lost_backlinks),
            newReferringDomains: int(
              item.new_referring_domains ?? item.new_reffering_domains,
            ),
            lostReferringDomains: int(
              item.lost_referring_domains ?? item.lost_reffering_domains,
            ),
            capturedAt,
          },
        ]
      : [];
  });
  // Postgres refuses an upsert that names one key twice; drop repeats first.
  await insertRows(
    uniqueBy(rows, (row) => row.month),
    (tx, chunk) =>
      tx
        .insert(backlinkHistory)
        .values(chunk)
        .onConflictDoUpdate({
          target: [
            backlinkHistory.projectId,
            backlinkHistory.target,
            backlinkHistory.month,
          ],
          set: {
            rank: sql`excluded.rank`,
            backlinks: sql`excluded.backlinks`,
            referringDomains: sql`excluded.referring_domains`,
            newBacklinks: sql`excluded.new_backlinks`,
            lostBacklinks: sql`excluded.lost_backlinks`,
            newReferringDomains: sql`excluded.new_referring_domains`,
            lostReferringDomains: sql`excluded.lost_referring_domains`,
            capturedAt: sql`excluded.captured_at`,
          },
        }),
  );
}
