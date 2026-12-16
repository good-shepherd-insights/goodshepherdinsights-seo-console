import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { parsePagespeedPayload } from "@/server/lib/pagespeedPayload";
import type { StoredLighthousePayload } from "@/server/lib/lighthouseStoredPayload";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";

/*
 * Lighthouse checks through Google's PageSpeed Insights API (v5). It is free:
 * with an API key, 25,000 checks a day and about 400 per 100 seconds. Without
 * a key it still answers, at a small shared quota.
 */

const ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"];
// A check takes 10-30s; Google stops one at about 60s.
const ATTEMPT_TIMEOUT_MS = 90_000;
const ATTEMPTS = 3;
const BACKOFF_MS = 2_000;

// One payload read+parse at a time per isolate. This runs in the
// open-seo-audit worker, and the raw report (1-10MB, held several times over
// while parsing) is what OOMed the main worker; concurrent checks bursting
// onto one isolate could do the same here. The fetches stay concurrent, and
// workerd streams un-read bodies, so queued siblings don't buffer.
let parseChain: Promise<unknown> = Promise.resolve();
function withParseLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = parseChain.then(fn, fn);
  parseChain = run.catch(() => {});
  return run;
}

/**
 * One page's Lighthouse report on phone or computer. A 429 or 5xx is tried
 * again (a check costs nothing); any other failure throws Google's message.
 */
export async function fetchPagespeedResult(input: {
  url: string;
  strategy: "mobile" | "desktop";
}): Promise<StoredLighthousePayload> {
  const query = new URLSearchParams({
    url: input.url,
    strategy: input.strategy,
  });
  for (const category of CATEGORIES) query.append("category", category);
  const key = await getOptionalEnvValue("GOOGLE_PAGESPEED_API_KEY");
  if (key) query.set("key", key);

  for (let attempt = 1; ; attempt++) {
    const backoff = () =>
      new Promise((resolve) => setTimeout(resolve, BACKOFF_MS * attempt));
    // Cleared once headers arrive: the body is read inside the parse lock,
    // which may wait behind other checks.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${ENDPOINT}?${query}`, {
        signal: controller.signal,
      });
    } catch (error) {
      if (attempt < ATTEMPTS) {
        await backoff();
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (response.ok) {
      return withParseLock(async () =>
        parsePagespeedPayload(await response.json(), input),
      );
    }
    const retry = response.status === 429 || response.status >= 500;
    if (retry && attempt < ATTEMPTS) {
      await response.body?.cancel();
      await backoff();
      continue;
    }
    // Google's own words, e.g. "Lighthouse returned error: NO_FCP. ...".
    const body = z
      .object({ error: z.object({ message: z.string() }) })
      .safeParse(await response.json().catch(() => null));
    throw new AppError(
      retry ? "UPSTREAM_UNAVAILABLE" : "INTERNAL_ERROR",
      body.success
        ? body.data.error.message
        : `PageSpeed Insights HTTP ${response.status}`,
    );
  }
}
