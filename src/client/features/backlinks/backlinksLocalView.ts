import { sort } from "remeda";
import { parseFilterTerms } from "@/server/lib/dataforseo/filters";
import {
  DEFAULT_BACKLINKS_SPAM_THRESHOLD,
  type BacklinksRowsFilters,
  type BacklinksRowsSortField,
  type BacklinksSortOrder,
  type ReferringDomainsFilters,
  type ReferringDomainsSortField,
  type TopPagesFilters,
  type TopPagesSortField,
} from "@/types/schemas/backlinks";
import type {
  BacklinksRow,
  ReferringDomainRow,
  TopPageRow,
} from "./backlinksPageTypes";

/**
 * Each tab saves one run of its first rows: all links, spam included, no
 * filters (serverFunctions/backlinks.ts). Every view is derived from it here,
 * free, with the provider's sort and filter meanings (backlinksApiFilters.ts,
 * dataforseo/backlinks.ts).
 */
type RowsView = {
  sortField: BacklinksRowsSortField;
  sortOrder: BacklinksSortOrder;
  filters: BacklinksRowsFilters;
  mode: "one_per_domain" | "as_is";
  hideSpam: boolean;
};
type DomainsView = {
  sortField: ReferringDomainsSortField;
  sortOrder: BacklinksSortOrder;
  filters: ReferringDomainsFilters;
};
type PagesView = {
  sortField: TopPagesSortField;
  sortOrder: BacklinksSortOrder;
  filters: TopPagesFilters;
};
type Saved<R> = { rows: R[] };

export function deriveRows<T extends Saved<BacklinksRow>>(
  data: T,
  view: RowsView,
): T {
  const f = view.filters;
  let rows = sortRows(
    data.rows.filter(
      (row) =>
        matchesTerms(row.urlFrom, f.include, f.exclude) &&
        inRange(row.domainFromRank, f.minDomainRank, f.maxDomainRank) &&
        inRange(row.rank, f.minLinkAuthority, f.maxLinkAuthority) &&
        inRange(row.spamScore, f.minSpamScore, f.maxSpamScore) &&
        (!f.linkType || row.isDofollow === (f.linkType === "dofollow")) &&
        (!f.hideLost || !row.isLost) &&
        (!f.hideBroken || !row.isBroken) &&
        (!f.domainFrom || row.domainFrom === f.domainFrom) &&
        // dataforseo/backlinks.ts: spam score below the threshold, or unknown.
        (!view.hideSpam ||
          row.spamScore == null ||
          row.spamScore < DEFAULT_BACKLINKS_SPAM_THRESHOLD),
    ),
    view.sortOrder,
    (row) =>
      ({
        rank: row.rank,
        domainRank: row.domainFromRank,
        spamScore: row.spamScore,
        firstSeen: row.firstSeen,
      })[view.sortField],
  );
  if (view.mode === "one_per_domain") {
    // shortcut: keeps each domain's first link in the current sort; DataForSEO doesn't document which link it keeps.
    const seen = new Set<string>();
    rows = rows.filter((row) => {
      if (row.domainFrom == null) return true;
      if (seen.has(row.domainFrom)) return false;
      seen.add(row.domainFrom);
      return true;
    });
  }
  return { ...data, rows };
}

export function deriveReferringDomains<T extends Saved<ReferringDomainRow>>(
  data: T,
  view: DomainsView,
): T {
  const f = view.filters;
  const rows = sortRows(
    data.rows.filter(
      (row) =>
        matchesTerms(row.domain, f.include, f.exclude) &&
        inRange(row.backlinks, f.minBacklinks, f.maxBacklinks) &&
        inRange(row.rank, f.minRank, f.maxRank) &&
        inRange(row.spamScore, f.minSpamScore, f.maxSpamScore),
    ),
    view.sortOrder,
    (row) => row[view.sortField],
  );
  return { ...data, rows };
}

export function deriveTopPages<T extends Saved<TopPageRow>>(
  data: T,
  view: PagesView,
): T {
  const f = view.filters;
  const rows = sortRows(
    data.rows.filter(
      (row) =>
        matchesTerms(row.page, f.include, f.exclude) &&
        inRange(row.backlinks, f.minBacklinks, f.maxBacklinks) &&
        inRange(
          row.referringDomains,
          f.minReferringDomains,
          f.maxReferringDomains,
        ) &&
        inRange(row.rank, f.minRank, f.maxRank),
    ),
    view.sortOrder,
    (row) => row[view.sortField],
  );
  return { ...data, rows };
}

/** Include terms match any (ilike), exclude terms drop all (not_ilike). */
function matchesTerms(
  value: string | null,
  include: string | undefined,
  exclude: string | undefined,
) {
  const text = (value ?? "").toLowerCase();
  const includes = parseFilterTerms(include);
  return (
    (includes.length === 0 ||
      (value != null && includes.some((term) => text.includes(term)))) &&
    parseFilterTerms(exclude).every((term) => !text.includes(term))
  );
}

function inRange(
  value: number | null,
  min: number | undefined,
  max: number | undefined,
) {
  return (
    (min === undefined || (value != null && value >= min)) &&
    (max === undefined || (value != null && value <= max))
  );
}

// shortcut: unknown values sort last and ties keep saved order; the provider's null and tie order is undocumented.
function sortRows<R>(
  rows: R[],
  order: "asc" | "desc",
  value: (row: R) => string | number | null,
) {
  const sign = order === "asc" ? 1 : -1;
  return sort(rows, (a, b) => {
    const x = value(a);
    const y = value(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return x < y ? -sign : x > y ? sign : 0;
  });
}
