import { XMLParser, XMLValidator } from "fast-xml-parser";
import { Parser } from "htmlparser2";
import { normalizeAndValidateStartUrl } from "@/server/lib/audit/url-policy";
import { publicFetch } from "@/server/lib/public-fetch";
import { DASHBOARD_URL, PRODUCT_NAME } from "@/shared/branding";

// Checks run on the user's own site before anything is sent to Google:
// whether a sitemap file is one Google can read, and whether a page carries
// the structured data the Indexing API is meant for. Ported from burns-gsc
// (lib/indexing.mjs preflightSitemap / parseSitemapBody).

const FETCH_TIMEOUT_MS = 20_000;
// shortcut: Google allows 50 MB per sitemap; a Worker reads at most 10 MB
// here. Raise it only with streaming parsing.
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_SITEMAP_URLS = 50_000;
const USER_AGENT = `${PRODUCT_NAME}-Check/1.0 (+${DASHBOARD_URL})`;

/** True when `url` belongs to the Search Console property `siteUrl`. */
export function propertyContains(siteUrl: string, url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  if (siteUrl.startsWith("sc-domain:")) {
    const domain = siteUrl.slice("sc-domain:".length).toLowerCase();
    const host = u.hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  }
  let p: URL;
  try {
    p = new URL(siteUrl);
  } catch {
    return false;
  }
  // Parsed URLs are normalized, so /a/../b cannot escape a URL-prefix property.
  return (
    u.protocol === p.protocol &&
    u.host.toLowerCase() === p.host.toLowerCase() &&
    u.pathname.startsWith(p.pathname)
  );
}

type Fetched = { ok: true; text: string } | { ok: false; problem: string };

/**
 * GET an address on the user's site through the SSRF-safe path, without
 * following redirects: Google is sent this exact address, so it must answer
 * itself.
 */
async function fetchOwnPage(url: string, accept: string): Promise<Fetched> {
  let response: Response;
  try {
    const safeUrl = await normalizeAndValidateStartUrl(url);
    response = await publicFetch(safeUrl, {
      headers: { "user-agent": USER_AGENT, accept },
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, problem: "Couldn’t reach this address." };
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    return {
      ok: false,
      problem: `It redirects to ${response.headers.get("location") ?? "another address"}. Use the final address instead.`,
    };
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    return {
      ok: false,
      problem: `It answered with status ${response.status}, not 200.`,
    };
  }
  const bytes = await readCapped(response);
  if (!bytes) return { ok: false, problem: "It is too large to check here." };
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const body = gzipped ? await gunzip(bytes) : bytes;
  if (!body) return { ok: false, problem: "Its gzip file couldn’t be opened." };
  return { ok: true, text: new TextDecoder().decode(body).replace(/^﻿/, "") };
}

async function readCapped(
  response: Response,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  return concat(parts, size);
}

async function gunzip(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return await readCapped(new Response(stream));
  } catch {
    return null;
  }
}

function concat(parts: Uint8Array[], size: number) {
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

const asArray = (value: unknown): unknown[] =>
  value == null ? [] : Array.isArray(value) ? value : [value];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (isRecord(value) && "#text" in value) return String(value["#text"]).trim();
  return "";
}

/** Page URLs (urlset) or child sitemaps (sitemapindex); entities are not
 *  expanded, so the parse is safe from XXE. */
function parseSitemap(
  text: string,
): { format: "urlset" | "sitemapindex"; locs: string[] } | { problem: string } {
  if (!text.trimStart().startsWith("<"))
    return { problem: "It isn’t an XML sitemap." };
  if (/<html[\s>]|<!doctype html/i.test(text.slice(0, 2000)))
    return { problem: "It’s a web page, not a sitemap." };
  const valid = XMLValidator.validate(text);
  if (valid !== true)
    return { problem: `The XML is broken on line ${valid.err.line}.` };
  const doc: unknown = new XMLParser({
    removeNSPrefix: true,
    processEntities: false,
    htmlEntities: false,
    ignoreDeclaration: true,
    ignorePiTags: true,
  }).parse(text);
  if (!isRecord(doc)) return { problem: "It isn’t an XML sitemap." };
  const locsUnder = (items: unknown) =>
    asArray(items)
      .map((item) =>
        decodeXml(textOf(isRecord(item) ? asArray(item.loc)[0] : undefined)),
      )
      .filter(Boolean);
  // An empty element parses as "".
  const child = (key: string, item: string) => {
    const node = doc[key];
    return isRecord(node) ? node[item] : undefined;
  };
  if (doc.urlset !== undefined)
    return { format: "urlset", locs: locsUnder(child("urlset", "url")) };
  if (doc.sitemapindex !== undefined)
    return {
      format: "sitemapindex",
      locs: locsUnder(child("sitemapindex", "sitemap")),
    };
  return { problem: "Its XML isn’t a sitemap (urlset) or a sitemap index." };
}

export type SitemapCheck = {
  name: string;
  state: "pass" | "fail" | "skipped";
  why?: string;
};

/** The first three checks of the design: opens, is a sitemap, belongs to the
 *  property. The 24-hour check is the service's (it reads the audit table). */
export async function checkSitemapFile(
  siteUrl: string,
  url: string,
): Promise<SitemapCheck[]> {
  const opens: SitemapCheck = { name: "Opens", state: "pass" };
  const valid: SitemapCheck = { name: "Is a valid sitemap", state: "skipped" };
  const belongs: SitemapCheck = { name: "Belongs to this site", state: "pass" };
  if (!propertyContains(siteUrl, url)) {
    belongs.state = "fail";
    belongs.why =
      "This address isn’t on this Search Console property, so Google won’t take it.";
    opens.state = "skipped";
    return [opens, valid, belongs];
  }
  const fetched = await fetchOwnPage(
    url,
    "application/xml,text/xml;q=0.9,*/*;q=0.1",
  );
  if (!fetched.ok) {
    opens.state = "fail";
    opens.why = fetched.problem;
    return [opens, valid, belongs];
  }
  const parsed = parseSitemap(fetched.text);
  if ("problem" in parsed) {
    valid.state = "fail";
    valid.why = parsed.problem;
    return [opens, valid, belongs];
  }
  const what = parsed.format === "sitemapindex" ? "sitemaps" : "pages";
  valid.state = "pass";
  if (parsed.locs.length === 0) {
    valid.state = "fail";
    valid.why = `It lists no ${what}.`;
  } else if (parsed.locs.length > MAX_SITEMAP_URLS) {
    valid.state = "fail";
    valid.why = `It lists ${parsed.locs.length.toLocaleString()} ${what}; Google’s limit is 50,000 per file.`;
  }
  const off = parsed.locs.filter((loc) => !propertyContains(siteUrl, loc));
  if (off.length > 0) {
    belongs.state = "fail";
    belongs.why = `${off.length.toLocaleString()} of its ${what} are on another site, for example ${off[0]}.`;
  }
  return [opens, valid, belongs];
}

export type LiveMarkup = "JobPosting" | "BroadcastEvent";

function hasType(node: Record<string, unknown>, type: string) {
  return asArray(node["@type"]).some(
    (t) => typeof t === "string" && t.replace(/^.*[/#:]/, "") === type,
  );
}

/** A JobPosting anywhere, or a VideoObject whose publication is a
 *  BroadcastEvent: the two kinds Google documents for the Indexing API. */
function findMarkup(value: unknown): LiveMarkup | null {
  for (const node of asArray(value)) {
    if (!isRecord(node)) continue;
    const object = node;
    if (hasType(object, "JobPosting")) return "JobPosting";
    if (
      hasType(object, "VideoObject") &&
      asArray(object.publication).some(
        (p) => isRecord(p) && hasType(p, "BroadcastEvent"),
      )
    )
      return "BroadcastEvent";
    for (const child of Object.values(object)) {
      if (child && typeof child === "object") {
        const found = findMarkup(child);
        if (found) return found;
      }
    }
  }
  return null;
}

/** Fetches the page now and reads its JSON-LD. */
export async function findLiveMarkup(
  url: string,
): Promise<{ markup: LiveMarkup | null } | { problem: string }> {
  const fetched = await fetchOwnPage(url, "text/html,*/*;q=0.1");
  if (!fetched.ok) return { problem: fetched.problem };
  const blocks: string[] = [];
  let current: string | null = null;
  const parser = new Parser({
    onopentag(name, attribs) {
      if (
        name === "script" &&
        attribs.type?.toLowerCase() === "application/ld+json"
      )
        current = "";
    },
    ontext(text) {
      if (current !== null) current += text;
    },
    onclosetag(name) {
      if (name === "script" && current !== null) {
        blocks.push(current);
        current = null;
      }
    },
  });
  parser.write(fetched.text);
  parser.end();
  for (const block of blocks) {
    try {
      const found = findMarkup(JSON.parse(block));
      if (found) return { markup: found };
    } catch {
      // Broken JSON-LD is ignored, as Google ignores it.
    }
  }
  return { markup: null };
}
