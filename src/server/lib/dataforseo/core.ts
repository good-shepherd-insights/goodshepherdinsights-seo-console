import { gatewayRefusal } from "@every-app/sdk/server";
import { AppError } from "@/server/lib/errors";
import type { ErrorCode } from "@/shared/error-codes";
import { DATAFORSEO_NOT_SET_UP_MESSAGE } from "@/shared/gateway-setup-messages";
import { getDataforseoFetch } from "@/server/lib/provider-access";
// No runtime cycle: envelope.ts imports only the DataforseoErrorClassifier
// type from here.
import {
  warnIfUpstreamResponseFailed,
  type DataforseoResponseLike,
  type DataforseoTaskLike,
} from "@/server/lib/dataforseo/envelope";
import { noteReportedMarket } from "@/server/lib/dataforseo/reported-market";

const API_BASE = "https://api.dataforseo.com";
const MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH = 1600;
// Safety ceiling on any live call, every attempt included.
const DATAFORSEO_REQUEST_TIMEOUT_MS = 90_000;
// One attempt of an idempotent read. One of DataForSEO's API hosts takes
// connections and then never answers (seen from prod, Dec 2026), so a stalled
// attempt is dropped and retried on a new connection instead of spending the
// whole budget. Reads measured on dev (Nov-Dec 2026) took at most 16s, so 25s
// is above any honest read and three attempts fit the 90s budget. Calls that
// can take longer (live SERP, up to 60s) opt out with attemptTimeoutMs: null.
const DATAFORSEO_ATTEMPT_TIMEOUT_MS = 25_000;
// Retry idempotent reads on a stalled attempt, a transient 5xx or a 429.
// Total attempts = retries + 1, all inside the request timeout above.
const DATAFORSEO_MAX_RETRIES = 2;
const DATAFORSEO_RETRY_BACKOFF_MS = 250;

/**
 * Translates a DataForSEO HTTP/task failure into a product-specific AppError
 * (e.g. "billing issue"). Returns null when the failure isn't one this
 * classifier recognises, so the caller can fall back to a generic error. See
 * {@link createDataforseoBillingClassifier}.
 */
export type DataforseoErrorClassifier = (
  status: number | undefined,
  details: string,
  path: string,
) => AppError | null;

function formatDataforseoErrorPayload(value: unknown): string {
  const text =
    typeof value === "string"
      ? value
      : (() => {
          try {
            return JSON.stringify(value);
          } catch {
            return String(value);
          }
        })();

  return text.length > MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH
    ? `${text.slice(0, MAX_DATAFORSEO_ERROR_PAYLOAD_LENGTH)}... [truncated]`
    : text;
}

function formatDataforseoRequestPath(url: RequestInfo): string {
  const rawUrl = typeof url === "string" ? url : url.url;
  try {
    return new URL(rawUrl).pathname;
  } catch {
    return rawUrl;
  }
}

/**
 * A refusal the Every App gateway made itself (the app doesn't ask for
 * DataForSEO, the gateway has no key, the call names no organization), as
 * opposed to DataForSEO's own answer
 * passed through, as OpenSEO's error; null for DataForSEO's answer.
 *
 * A missing key gets OpenSEO's own sentence as the message: rank checks store
 * error.message and the MCP tools answer with it, and the gateway's wording
 * is its operator's. The gateway's text stays in the details.
 */
async function gatewayRefusalError(response: Response) {
  const refusal = await gatewayRefusal(response);
  if (!refusal) return null;
  const details = {
    provider: "dataforseo",
    gatewayError: refusal.code,
    gatewayMessage: refusal.message,
  };
  if (refusal.code === "integration_not_configured") {
    return new AppError(
      "DATAFORSEO_AUTH_FAILED",
      DATAFORSEO_NOT_SET_UP_MESSAGE,
      details,
    );
  }
  return new AppError("AUTH_CONFIG_MISSING", refusal.message, details);
}

/**
 * A DataForSEO response body as text, inflated first if it is still gzip.
 * The first two bytes decide, not Content-Encoding: runtimes that already
 * decoded the body keep that header, so trusting it would inflate twice.
 */
export async function readDataforseoText(response: Response): Promise<string> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    return new TextDecoder().decode(bytes);
  }
  const inflated = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(inflated).text();
}

/** A request-deadline abort as UPSTREAM_UNAVAILABLE; any other error as is. */
function asDataforseoTimeoutError(error: unknown, url: RequestInfo): unknown {
  if (
    !(error instanceof Error) ||
    (error.name !== "TimeoutError" && error.name !== "AbortError")
  )
    return error;
  const path = formatDataforseoRequestPath(url);
  // Non-reportable, so the error handlers won't log it: warn to keep timeouts
  // visible in Workers Observability.
  console.warn("dataforseo.upstream-timeout", {
    event: "dataforseo.upstream-timeout",
    path,
  });
  const timeoutError = new AppError(
    "UPSTREAM_UNAVAILABLE",
    `DataForSEO request timed out on ${path}`,
    { provider: "dataforseo", providerPath: path },
  );
  timeoutError.name = "DataForSEOTimeoutError";
  return timeoutError;
}

/**
 * The single authenticated `fetch` used by every DataForSEO call. Throws on
 * non-2xx; task-level failures (which return HTTP 200) are handled downstream
 * by {@link assertOk}. An optional classifier maps recognised HTTP failures to
 * product errors.
 */
function createAuthenticatedFetch(
  classify?: DataforseoErrorClassifier,
  maxServerErrorRetries = DATAFORSEO_MAX_RETRIES,
  attemptTimeoutMs: number | null = DATAFORSEO_ATTEMPT_TIMEOUT_MS,
) {
  return async (url: RequestInfo, init?: RequestInit): Promise<Response> => {
    const providerFetch = await getDataforseoFetch();
    // Resolve the signal once so retries share the overall request timeout
    // rather than restarting a fresh 60s budget on each attempt.
    const signal =
      init?.signal ?? AbortSignal.timeout(DATAFORSEO_REQUEST_TIMEOUT_MS);
    // Ask for gzip explicitly: the Docker edition's runtime sends no
    // Accept-Encoding, so DataForSEO answers uncompressed (~9.9 MB vs ~0.6 MB
    // for the US location list) and slow links hit the timeout. That runtime
    // then leaves the body gzipped, so read it with readDataforseoText.
    const headers = new Headers(init?.headers);
    if (!headers.has("Accept-Encoding")) headers.set("Accept-Encoding", "gzip");

    const backoff = (attempt: number) =>
      new Promise((resolve) =>
        setTimeout(resolve, DATAFORSEO_RETRY_BACKOFF_MS * (attempt + 1)),
      );

    for (let attempt = 0; ; attempt++) {
      const retriesLeft = attempt < maxServerErrorRetries;
      // Only idempotent reads get a per-attempt deadline: billed calls
      // (maxServerErrorRetries 0) are never replayed, so they keep the budget.
      const attemptSignal =
        retriesLeft && attemptTimeoutMs !== null
          ? AbortSignal.any([signal, AbortSignal.timeout(attemptTimeoutMs)])
          : signal;
      let response: Response;
      try {
        response = await providerFetch(url, {
          ...init,
          headers,
          signal: attemptSignal,
        });
      } catch (error) {
        // A stalled attempt of a read: the customer is charged only for the
        // answer that comes back, so a replay never bills them twice.
        if (retriesLeft && attemptSignal.aborted && !signal.aborted) {
          console.warn("dataforseo.attempt-stalled", {
            event: "dataforseo.attempt-stalled",
            path: formatDataforseoRequestPath(url),
            attempt: attempt + 1,
          });
          await backoff(attempt);
          continue;
        }
        // Both abort flavours mean "we ran out of time", and neither carries a
        // useful name of its own: the shared budget above rejects with
        // TimeoutError, while Lighthouse passes its own AbortController
        // deadline via init.signal and rejects with AbortError. Classify them
        // so callers get a provider-degradation error instead of an anonymous
        // internal one.
        throw asDataforseoTimeoutError(error, url);
      }
      if (response.ok) return response;

      // A gateway refusal: retrying can't fix it.
      const refused = await gatewayRefusalError(response);
      if (refused) throw refused;

      // Transient upstream 5xx or rate limit on an idempotent read -> back
      // off and retry.
      if ((response.status >= 500 || response.status === 429) && retriesLeft) {
        await response.body?.cancel();
        await backoff(attempt);
        continue;
      }

      const rawText = await readDataforseoText(response);
      const path = formatDataforseoRequestPath(url);
      const classified = classify?.(response.status, rawText, path);
      if (classified) throw classified;

      // An unverified account (status_code 40104) answers with 403, not 401.
      const code: ErrorCode =
        response.status >= 500
          ? "UPSTREAM_UNAVAILABLE"
          : response.status === 429
            ? "RATE_LIMITED"
            : response.status === 401 || response.status === 403
              ? "DATAFORSEO_AUTH_FAILED"
              : "INTERNAL_ERROR";
      const error = new AppError(
        code,
        `DataForSEO HTTP ${response.status} on ${path}`,
        {
          provider: "dataforseo",
          providerStatus: String(response.status),
          providerPath: path,
          responseBody: formatDataforseoErrorPayload(rawText),
        },
      );
      error.name = "DataForSEOHttpError";
      // UPSTREAM_UNAVAILABLE is non-reportable, and the error handlers only log
      // what they capture, so warn here to keep the provider's failure rate
      // visible in Workers Observability. Warn, not error: there is nothing in
      // the app to fix.
      if (code === "UPSTREAM_UNAVAILABLE")
        console.warn("dataforseo.upstream-http-failed", {
          event: "dataforseo.upstream-http-failed",
          path,
          status: response.status,
        });
      throw error;
    }
  };
}

type DataforseoRequestOptions = {
  /** Maps a recognised access / billing HTTP failure to a product error. */
  classify?: DataforseoErrorClassifier;
  /**
   * Set 0 for billed, non-idempotent calls (business task_post, Lighthouse):
   * a 5xx does not prove the provider skipped the charge, so those must never
   * be replayed. Defaults to retrying idempotent reads on a stalled attempt,
   * a transient 5xx or a 429.
   */
  maxServerErrorRetries?: number;
  /**
   * One attempt's deadline before a read is retried; 25s unless given. null
   * for a call whose honest answer can take longer: cutting it off would bill
   * the finished call and then run it again.
   */
  attemptTimeoutMs?: number | null;
  /** The sandbox host validates requests like production at zero cost. */
  baseUrl?: string;
  signal?: AbortSignal;
};

async function requestDataforseo<TTask extends DataforseoTaskLike>(
  method: "GET" | "POST",
  path: string,
  body: unknown,
  options: DataforseoRequestOptions,
): Promise<DataforseoResponseLike<TTask> | null> {
  const doFetch = createAuthenticatedFetch(
    options.classify,
    options.maxServerErrorRetries,
    options.attemptTimeoutMs,
  );
  const url = `${options.baseUrl ?? API_BASE}${path}`;
  const response = await doFetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    body: method === "POST" ? JSON.stringify(body) : undefined,
    signal: options.signal,
  });
  // The deadline also covers the body: a slow response can send its headers
  // in time and still run out the clock while the body streams in.
  let text: string;
  try {
    text = await readDataforseoText(response);
  } catch (error) {
    throw asDataforseoTimeoutError(error, url);
  }
  if (text === "") return null;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the task type is the caller's claim about the payload; billing metadata and item fields are validated downstream (envelope.ts + section Zod schemas)
  const parsed = JSON.parse(text) as DataforseoResponseLike<TTask>;
  warnIfUpstreamResponseFailed(parsed, path);
  noteReportedMarket(parsed);
  return parsed;
}

/**
 * POST `tasks` (the standard array-of-task-payloads body) to a DataForSEO
 * endpoint and return the parsed response envelope. The task type parameter is
 * the caller's claim about the payload shape — fields we act on are validated
 * downstream (billing metadata in envelope.ts, items via the section fetchers'
 * Zod schemas). Auth is read per-call from the Worker env.
 */
export function dataforseoPost<
  TTask extends DataforseoTaskLike = DataforseoTaskLike,
>(
  path: string,
  tasks: unknown[],
  options: DataforseoRequestOptions = {},
): Promise<DataforseoResponseLike<TTask> | null> {
  return requestDataforseo("POST", path, tasks, options);
}

/**
 * POST like {@link dataforseoPost} but return the UN-CONSUMED Response
 * (headers only) — the same auth, retry policy, and HTTP-error ladder apply.
 * For the one endpoint whose body is too big to read eagerly: Lighthouse
 * gates its multi-MB body reads behind a parse lock in the audit worker, and
 * passes its own `signal` so the timeout can be cleared once headers arrive.
 */
export function dataforseoPostResponse(
  path: string,
  tasks: unknown[],
  options: DataforseoRequestOptions & { signal?: AbortSignal } = {},
): Promise<Response> {
  const doFetch = createAuthenticatedFetch(
    options.classify,
    options.maxServerErrorRetries,
    options.attemptTimeoutMs,
  );
  return doFetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(tasks),
    signal: options.signal,
  });
}

/** GET a DataForSEO endpoint (task_get collection, appendix/locations data). */
export function dataforseoGet<
  TTask extends DataforseoTaskLike = DataforseoTaskLike,
>(
  path: string,
  options: DataforseoRequestOptions = {},
): Promise<DataforseoResponseLike<TTask> | null> {
  return requestDataforseo("GET", path, undefined, options);
}
