import { z } from "zod";
import { env } from "cloudflare:workers";
import type { Response as BrowserResponse } from "@cloudflare/workers-types";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import {
  CLOUDFLARE_RENDER_TIMEOUT_MS,
  CLOUDFLARE_USD_PER_ATTEMPT,
} from "@/shared/prices";
import { classifyFetch } from "../classify-fetch";
import {
  failureOf,
  readProviderJson,
  retryAfterMs,
  usableHtml,
  type RenderProvider,
} from "./types";

/** The one Browser Run action audits use, over its binding or its REST API. */
type ContentBrowser = {
  quickAction(
    action: "content",
    options: {
      url: string;
      cacheTTL: number;
      gotoOptions: { waitUntil: "networkidle2"; timeout: number };
    },
  ): Promise<Response | BrowserResponse>;
};

const cloudflareSchema = z.object({
  success: z.literal(true),
  result: z.string(),
  meta: z.object({
    status: z.number().int(),
    finalUrl: z.string().url(),
    headers: z.record(z.string(), z.string()).optional(),
  }),
});

/** Browser Run over its REST API, for deployments without the binding
 *  (Docker, local dev). Undefined when its account and token are not set. */
async function browserRunApi(): Promise<ContentBrowser | undefined> {
  const accountId = await getOptionalEnvValue("BROWSER_RUN_ACCOUNT_ID");
  const token = await getOptionalEnvValue("BROWSER_RUN_API_TOKEN");
  if (!accountId || !token) return undefined;
  return {
    quickAction: (action, { cacheTTL, ...body }) =>
      fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/browser-run/${action}?cacheTTL=${cacheTTL}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(body.gotoOptions.timeout + 15_000),
        },
      ),
  };
}

/**
 * Cloudflare Browser Run, first because it costs a fraction of Context. Each
 * attempt is billed as its full timeout; a 429 launched no browser.
 * Workers Paid allows 30 Quick Actions a second; the crawl window runs two.
 */
export const cloudflareRenderer: RenderProvider = {
  id: "cloudflare",
  concurrency: 2,
  busyRetries: 3,
  maxUsdPerAttempt: CLOUDFLARE_USD_PER_ATTEMPT,
  async connect() {
    const browser = env.BROWSER ?? (await browserRunApi());
    if (!browser) return undefined;
    return async (url) => {
      const usd = CLOUDFLARE_USD_PER_ATTEMPT;
      try {
        const response = await browser.quickAction("content", {
          url,
          cacheTTL: 0,
          gotoOptions: {
            waitUntil: "networkidle2",
            timeout: CLOUDFLARE_RENDER_TIMEOUT_MS,
          },
        });
        if (response.status === 429) {
          await response.body?.cancel();
          return {
            failure: "busy",
            usd: 0,
            retryAfterMs: retryAfterMs(response.headers.get("retry-after")),
          };
        }
        if (!response.ok) {
          await response.body?.cancel();
          return { failure: "failed", usd };
        }
        const data = cloudflareSchema.parse(await readProviderJson(response));
        const { status, finalUrl, headers } = data.meta;
        const html = usableHtml(url, finalUrl, data.result);
        const mitigated = Object.entries(headers ?? {}).some(
          ([name, value]) =>
            name.toLowerCase() === "cf-mitigated" && Boolean(value.trim()),
        );
        if (
          status >= 400 ||
          classifyFetch(status, mitigated, html.slice(0, 4_000)) !== "ok"
        ) {
          return { failure: "refused", usd };
        }
        return { page: { html, status }, usd };
      } catch (error) {
        // Provider bodies/errors can contain page data. Nothing raw is logged.
        return { failure: failureOf(error), usd };
      }
    };
  },
};
