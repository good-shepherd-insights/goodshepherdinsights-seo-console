import { DEFAULT_BACKLINKS_SPAM_THRESHOLD } from "@/types/schemas/backlinks";

/** Google Search Console's Disavow Links tool, where the file is uploaded. */
export const DISAVOW_LINKS_TOOL_URL =
  "https://search.google.com/search-console/disavow-links";

export const DISAVOW_CHECK_NOTE =
  "Check that these links are really bad before disavowing them. Google says most sites don't need to disavow anything, and disavowing good links can hurt rankings. A spam score is a heuristic, not a verdict.";

/**
 * Google's disavow tool rejects Domain (sc-domain:) properties, so name the
 * URL-prefix property to upload to. `target` may be a host, a host/path, or a
 * full page URL; only its host is used.
 */
export function disavowPropertyNote(target: string): string {
  const host = target
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0];
  return `Google only accepts disavow files on URL-prefix properties. If your Search Console uses a Domain property, add https://${host}/ as a URL-prefix property and upload there.`;
}

/**
 * The rows whose spam score is at or above the backlinks spam threshold, one
 * per domain (the first seen), with the domain lowercased. Unknown scores are
 * left out. Order is kept.
 */
export function collectSpamDomains<
  Row extends {
    domain: string | null | undefined;
    spamScore: number | null | undefined;
  },
>(rows: readonly Row[]): Array<Row & { domain: string; spamScore: number }> {
  const byDomain = new Map<
    string,
    Row & { domain: string; spamScore: number }
  >();
  for (const row of rows) {
    const domain = row.domain?.trim().toLowerCase().replace(/\.$/, "");
    if (
      domain &&
      !byDomain.has(domain) &&
      row.spamScore != null &&
      row.spamScore >= DEFAULT_BACKLINKS_SPAM_THRESHOLD
    ) {
      byDomain.set(domain, { ...row, domain, spamScore: row.spamScore });
    }
  }
  return [...byDomain.values()];
}

/**
 * Google's disavow file format: optional `#` comment lines, then one
 * `domain:example.com` line per domain.
 */
export function buildDisavowFile(
  domains: readonly string[],
  comments: readonly string[] = [],
): string {
  const lines = [
    ...comments.map((comment) => `# ${comment.replace(/[\r\n]+/g, " ")}`),
    ...domains.map((domain) => `domain:${domain}`),
  ];
  return `${lines.join("\n")}\n`;
}
