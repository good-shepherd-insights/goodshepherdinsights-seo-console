// Site reading for website research: Jina Reader renders each page and
// returns its text; the plain fetch (sitemap + homepage) is the fallback when
// Jina can't read a site.

import { z } from "zod";
import { DASHBOARD_URL } from "@/shared/branding";
import { publicFetch } from "@/server/lib/public-fetch";
import {
  hostnameExists,
  normalizeAndValidateStartUrl,
} from "@/server/lib/audit/url-policy";
import {
  type WebsiteReadFailure,
  websiteReadFailureMessage,
} from "@/types/schemas/projectWebsite";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";

const MAX_PAGES = 5;
// A sitemap index can list hundreds of child sitemaps; the first few are enough
// to find a site's representative pages.
const MAX_CHILD_SITEMAPS = 3;
const PER_PAGE_CHAR_LIMIT = 4000;
const FETCH_TIMEOUT_MS = 10_000;
// Covers chains like https://apex -> http://www -> https://www.
const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 2_000_000;
const JINA_TIMEOUT_MS = 30_000;
// The pages a business describes itself on, read before any others.
const KEY_PAGE =
  /about|service|product|pricing|price|contact|team|location|menu|work/i;
const USER_AGENT = `MarylandInsights-Onboarding/1.0 (+${DASHBOARD_URL})`;

type ScrapedPage = {
  url: string;
  title: string | null;
  text: string;
};

type SiteReadResult = {
  pages: ScrapedPage[];
  /** True when we couldn't read any page (blocked, offline, etc.). */
  blocked: boolean;
};

// Bounded read: accumulate up to MAX_RESPONSE_BYTES regardless of whether
// content-length is present (chunked / CDN responses often omit it).
export async function readBoundedText(
  response: Response,
): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let result = "";
  let bytesRead = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytesRead += value.byteLength;
    if (bytesRead > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      return null;
    }
    result += decoder.decode(value, { stream: true });
  }
  result += decoder.decode();
  return result;
}

async function fetchText(url: string): Promise<string | null> {
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await publicFetch(current, {
        headers: { "user-agent": USER_AGENT, accept: "text/html,*/*" },
        // Manual redirects so we can re-validate each hop against the SSRF guard;
        // redirect:"follow" would let a 30x to an internal host bypass it.
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.ok) return await readBoundedText(response);
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) {
        await response.body?.cancel();
        if (response.status === 404 || response.status === 410) return null;
        break;
      }
      // Re-validates host, blocks private IPs, and does DoH DNS resolution.
      try {
        current = await normalizeAndValidateStartUrl(
          new URL(location, current).toString(),
        );
      } catch {
        return null;
      }
    }
  } catch {
    // Timeouts, TLS and network errors: the page is unreadable.
  }
  return null;
}

/**
 * Pulls the <loc> entries from a sitemap body: page URLs from a urlset, child
 * sitemap URLs from a sitemap index. Resolves relative/protocol-relative
 * entries against the origin and keeps same-origin ones only.
 */
function parseSitemapLocs(xml: string, origin: string): string[] {
  const urls: string[] = [];
  const regex = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    let resolved: URL;
    try {
      resolved = new URL(match[1], origin);
    } catch {
      continue;
    }
    if (resolved.origin === origin) {
      urls.push(resolved.toString());
    }
  }
  return urls;
}

function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex\b/i.test(xml);
}

/**
 * Page URLs from the site's /sitemap.xml. When that is a sitemap index, reads
 * its first few same-origin child sitemaps (not nested indexes) until `limit`
 * pages are found.
 */
async function discoverSitemapUrls(
  origin: string,
  limit: number,
): Promise<string[]> {
  const sitemap = await fetchText(`${origin}/sitemap.xml`);
  if (!sitemap) return [];
  if (!isSitemapIndex(sitemap)) return parseSitemapLocs(sitemap, origin);

  const urls: string[] = [];
  const children = parseSitemapLocs(sitemap, origin).slice(
    0,
    MAX_CHILD_SITEMAPS,
  );
  for (const child of children) {
    if (urls.length >= limit) break;
    const childSitemap = await fetchText(child);
    if (childSitemap && !isSitemapIndex(childSitemap)) {
      urls.push(...parseSitemapLocs(childSitemap, origin));
    }
  }
  return urls;
}

function extractTitle(html: string): string | null {
  const match = /<title[^>]*>([^<]*)<\/title>/i.exec(html);
  return match ? decodeEntities(match[1].trim()) : null;
}

/** Strips scripts/styles/tags and collapses whitespace into readable text. */
function htmlToText(html: string): string {
  const withoutBlocks = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const text = withoutBlocks
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return decodeEntities(text);
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/** Fetches one (already-validated) URL and shapes it as a page, or null if it
 * couldn't be read or yielded no text. */
async function scrapePage(url: string): Promise<ScrapedPage | null> {
  const html = await fetchText(url);
  if (!html) {
    return null;
  }
  const text = htmlToText(html).slice(0, PER_PAGE_CHAR_LIMIT);
  if (text.length === 0) {
    return null;
  }
  // Extracted titles and shortened text can retain their entire source string
  // in V8. Detach them before pages accumulate in results or chat transcripts.
  return structuredClone({ url, title: extractTitle(html), text });
}

/**
 * Reads a specific list of page URLs as plain text — used when the caller names
 * exact pages (the user's own or a competitor's) rather than asking us to
 * discover a site. Each URL is independently run through the SSRF guard, so a
 * blocked or unreachable URL is skipped rather than failing the batch.
 */
export async function readPages(
  urls: string[],
  maxPages: number = MAX_PAGES,
): Promise<SiteReadResult> {
  const pages: ScrapedPage[] = [];
  for (const rawUrl of urls.slice(0, maxPages)) {
    let url: string;
    try {
      // Re-validates host, blocks private/metadata IPs, does DoH DNS resolution.
      url = await normalizeAndValidateStartUrl(rawUrl);
    } catch {
      continue; // blocked or unparseable URL
    }
    const page = await scrapePage(url);
    if (page) {
      pages.push(page);
    }
  }

  return { pages, blocked: pages.length === 0 };
}

/**
 * Lists a site's page URLs without reading them: the homepage plus what the
 * sitemap declares, capped at `limit`. Lets an agent see what a site has and
 * choose which pages to read (readPages) instead of blindly taking the first N.
 */
export async function discoverSiteUrls(
  domain: string,
  limit: number,
): Promise<{ urls: string[]; blocked: boolean }> {
  let rootUrl: string;
  try {
    rootUrl = await normalizeAndValidateStartUrl(domain);
  } catch {
    // Blocked (private/metadata host) or unparseable domain — nothing to list.
    return { urls: [], blocked: true };
  }
  const origin = new URL(rootUrl).origin;

  const discovered = await discoverSitemapUrls(origin, limit);
  const urls = [rootUrl, ...discovered.filter((url) => url !== rootUrl)];
  return { urls: urls.slice(0, limit), blocked: false };
}

/**
 * Discovers a site's representative URLs (homepage + sitemap) and reads them.
 * Just URL discovery on top of readPages, which does the validated fetching.
 */
const jinaPageSchema = z.object({
  data: z.object({
    url: z.string(),
    title: z.string().nullish(),
    content: z.string(),
    links: z.record(z.string(), z.string()).nullish(),
  }),
});

/** One page through Jina Reader, which renders JavaScript; null on any failure. */
async function readWithJina(url: string, withLinks = false) {
  const apiKey = await getOptionalEnvValue("JINA_API_KEY");
  try {
    const response = await fetch(`https://r.jina.ai/${url}`, {
      headers: {
        accept: "application/json",
        ...(withLinks ? { "x-with-links-summary": "true" } : {}),
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      signal: AbortSignal.timeout(JINA_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const parsed = jinaPageSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.data : null;
  } catch {
    return null;
  }
}

const toPage = (page: {
  url: string;
  title?: string | null;
  content: string;
}) =>
  structuredClone({
    url: page.url,
    title: page.title ?? null,
    text: page.content.slice(0, PER_PAGE_CHAR_LIMIT),
  });

/**
 * Reads the homepage, then the site's own pages it links to, key pages
 * (about, services, pricing, contact) first. Null when Jina can't read the
 * homepage, so the caller falls back to the plain fetch.
 */
async function readSiteWithJina(startUrl: string, maxPages: number) {
  const home = await readWithJina(startUrl, true);
  if (!home?.content.trim()) return null;
  const origin = new URL(home.url).origin;
  const links = [
    ...new Set(
      Object.values(home.links ?? {}).flatMap((link) => {
        try {
          const url = new URL(link);
          url.hash = "";
          return url.origin === origin && url.toString() !== home.url
            ? [url.toString()]
            : [];
        } catch {
          return [];
        }
      }),
    ),
  ];
  const chosen = [
    ...links.filter((link) => KEY_PAGE.test(new URL(link).pathname)),
    ...links.filter((link) => !KEY_PAGE.test(new URL(link).pathname)),
  ].slice(0, maxPages - 1);
  const pages = await Promise.all(chosen.map((link) => readWithJina(link)));
  return [home, ...pages].flatMap((page) =>
    page?.content.trim() ? [toPage(page)] : [],
  );
}

/**
 * Reads a site through Jina, or through the plain fetch (homepage + sitemap)
 * when Jina can't read it.
 */
export async function readSite(
  domain: string,
  maxPages: number = MAX_PAGES,
): Promise<SiteReadResult> {
  let startUrl: string | null = null;
  try {
    startUrl = await normalizeAndValidateStartUrl(domain);
  } catch {
    // Invalid or blocked: the plain path below reports it as blocked.
  }
  const pages = startUrl ? await readSiteWithJina(startUrl, maxPages) : null;
  if (pages?.length) return { pages, blocked: false };
  const discovered = await discoverSiteUrls(domain, maxPages);
  if (discovered.blocked) {
    return { pages: [], blocked: true };
  }
  const site = await readPages(discovered.urls, maxPages);
  const root = new URL(discovered.urls[0]);
  if (!site.blocked || root.hostname.startsWith("www.")) return site;
  // Some sites only serve their www host (e.g. the bare domain's TLS
  // certificate is missing), so retry there before giving up.
  root.hostname = `www.${root.hostname}`;
  // The setter ignores invalid hosts, so IP literals keep their original host.
  if (!root.hostname.startsWith("www.")) return site;
  return readSite(root.toString(), maxPages);
}

/**
 * Why `readSite` found nothing to read on a website, as the sentence to show:
 * one DNS lookup and one plain request to the homepage, on the failure path
 * only.
 */
export async function explainUnreadableSite(website: string): Promise<string> {
  const host = new URL(
    /^https?:\/\//.test(website) ? website : `https://${website}`,
  ).hostname.replace(/^www\./, "");
  return websiteReadFailureMessage(await siteReadFailure(host), host);
}

async function siteReadFailure(host: string): Promise<WebsiteReadFailure> {
  const [bare, www] = await Promise.all([
    hostnameExists(host),
    hostnameExists(`www.${host}`),
  ]);
  if (!bare && !www) return "not_found";
  let startUrl: string;
  try {
    startUrl = await normalizeAndValidateStartUrl(bare ? host : `www.${host}`);
  } catch {
    return "unreachable";
  }
  try {
    // A redirect is not followed: it could point anywhere, and it already
    // shows the site answers.
    const response = await fetch(startUrl, {
      redirect: "manual",
      signal: AbortSignal.timeout(8_000),
    });
    if ([401, 403, 429].includes(response.status)) return "blocked";
    if (response.status === 404 || response.status === 410)
      return "page_missing";
    if (response.status >= 500) return "site_error";
    return "empty";
  } catch {
    // Timeouts, refused connections and certificate errors all land here.
    return "unreachable";
  }
}
