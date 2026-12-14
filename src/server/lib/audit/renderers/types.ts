import type { Response as BrowserResponse } from "@cloudflare/workers-types";
import { AppError } from "@/server/lib/errors";
import {
  renderEmptyResponse,
  renderFailed,
  renderInvalidTarget,
} from "@/shared/errors";
import {
  MAX_HTML_BYTES,
  readTextUpTo,
  truncateToBytes,
} from "../html-response";
import { normalizeUrl } from "../url-utils";

/** The rendered HTML, with the origin's status when the renderer reports it. */
export type RenderedPage = { html: string; status: number | null };

/**
 * Why a provider did not return a page.
 * - busy: the provider turned the request away unbilled; worth waiting out.
 * - refused: the page or origin refused the browser (challenge, 4xx/5xx,
 *   a redirect to another URL, an empty document).
 * - timeout: the page did not load in time.
 * - failed: anything else (provider error, unreadable answer).
 */
export type RenderFailure = "busy" | "refused" | "timeout" | "failed";

/** One attempt's result. `usd` is what the attempt cost, failed or not. */
export type RenderOutcome =
  | { page: RenderedPage; usd: number }
  | { failure: RenderFailure; usd: number; retryAfterMs?: number };

/** One way to render a page. Adding a provider is one file plus its entry in RENDER_PROVIDERS. */
export type RenderProvider = {
  /** Logged with each attempt. */
  id: string;
  /** Renders one audit runs on this provider at once. */
  concurrency: number;
  /** How many times a busy answer is waited out before moving on. */
  busyRetries: number;
  /** The most one attempt can cost, for the audit's credit hold. */
  maxUsdPerAttempt: number;
  /** Undefined when this deployment has no credentials for the provider. */
  connect(): Promise<((url: string) => Promise<RenderOutcome>) | undefined>;
};

/** Every provider failed; `failure` is the last provider's reason. */
export class RenderError extends AppError {
  constructor(readonly failure: RenderFailure) {
    super(renderFailed.code, renderFailed.message);
  }
}

// JSON escaping can expand HTML several-fold. Bound the transport before
// JSON.parse as well as the decoded HTML before it reaches the parser.
// A body cut off at the bound is incomplete JSON, so parsing rejects it.
export async function readProviderJson(
  response: Response | BrowserResponse,
): Promise<unknown> {
  return JSON.parse(await readTextUpTo(response, 4 * MAX_HTML_BYTES));
}

/**
 * The rendered HTML to analyze: the same first MAX_HTML_BYTES the direct
 * crawl keeps. Throws when the document is not this URL's page.
 */
export function usableHtml(url: string, finalUrl: string, html: string) {
  // The existing direct fetch records redirects one hop at a time. A browser
  // must not silently substitute another URL's content into this page row.
  if (normalizeUrl(finalUrl, url) !== normalizeUrl(url, url)) {
    throw new AppError(renderInvalidTarget.code, renderInvalidTarget.message);
  }
  if (!html.trim())
    throw new AppError(renderEmptyResponse.code, renderEmptyResponse.message);
  return truncateToBytes(html, MAX_HTML_BYTES);
}

/** A thrown abort is a timeout, usableHtml's rejection a refusal. */
export function failureOf(error: unknown): RenderFailure {
  if (error instanceof AppError) return "refused";
  return error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
    ? "timeout"
    : "failed";
}

/** Seconds from a Retry-After header, as milliseconds. */
export function retryAfterMs(value: string | null | undefined) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
}
