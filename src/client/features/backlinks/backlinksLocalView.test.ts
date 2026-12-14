import { expect, it } from "vitest";
import { deriveRows } from "./backlinksLocalView";
import type { BacklinksRow } from "./backlinksPageTypes";

const link = (
  domainFrom: string,
  rank: number,
  spamScore: number | null,
): BacklinksRow => ({
  domainFrom,
  rank,
  spamScore,
  urlFrom: null,
  urlTo: null,
  anchor: null,
  itemType: null,
  isDofollow: null,
  relAttributes: [],
  domainFromRank: null,
  pageFromRank: null,
  firstSeen: null,
  lastSeen: null,
  isLost: false,
  isBroken: false,
  linksCount: null,
});

it("hides spam like the provider and keeps each domain's first link in the sort", () => {
  const saved = {
    rows: [
      link("a.com", 10, 0),
      link("a.com", 30, null),
      link("b.com", 20, 40),
      link("c.com", 5, 39),
    ],
  };
  const view = {
    sortField: "rank",
    sortOrder: "desc",
    filters: {},
    mode: "one_per_domain",
    hideSpam: true,
  } as const;

  // Spam score 40 is hidden; unknown and 39 stay (backlink_spam_score < 40 or null).
  expect(deriveRows(saved, view).rows).toEqual([
    link("a.com", 30, null),
    link("c.com", 5, 39),
  ]);
  expect(
    deriveRows(saved, { ...view, mode: "as_is", hideSpam: false }).rows.map(
      (row) => row.rank,
    ),
  ).toEqual([30, 20, 10, 5]);
});
