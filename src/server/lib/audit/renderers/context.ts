import { z } from "zod";
import { callContext, type ContextResponse } from "@/server/lib/context/client";
import {
  getContextFetch,
  hasProviderAccess,
} from "@/server/lib/provider-access";
import { CONTEXT_USD_PER_CREDIT } from "@/shared/prices";
import { failureOf, usableHtml, type RenderProvider } from "./types";

const contextSchema = z.object({
  success: z.literal(true),
  type: z.literal("html"),
  html: z.string(),
  metadata: z.object({ finalUrl: z.string().url() }),
  finalDOMState: z.literal("loaded"),
});
// Context's answer past the account's concurrency limit: an unbilled 429.
const busySchema = z.object({
  error_data: z.object({ retry_after_seconds: z.number().nonnegative() }),
});

/**
 * Context.dev, for pages Cloudflare could not render: a failure, a bot
 * challenge, or an origin error. The current plan runs one request per
 * account at once. One scrape is one credit, billed whether or not the
 * document was usable, so only an unbilled busy answer is ever retried.
 */
export const contextRenderer: RenderProvider = {
  id: "context",
  concurrency: 1,
  busyRetries: 5,
  maxUsdPerAttempt: CONTEXT_USD_PER_CREDIT,
  async connect() {
    // Behind a gateway a fetch always exists; access says whether it's set up.
    if (!(await hasProviderAccess("context"))) return undefined;
    const contextFetch = await getContextFetch();
    if (!contextFetch) return undefined;
    return async (url) => {
      let response: ContextResponse;
      try {
        response = await callContext(contextFetch, {
          path: "/web/scrape/html",
          query: {
            url,
            maxAgeMs: "0",
            useMainContentOnly: "false",
            waitForMs: "1000",
            "pdf[shouldParse]": "false",
            "timeoutOpts[milliseconds]": "30000",
            "timeoutOpts[behavior]": "fail",
          },
          timeoutMs: 35_000,
        });
      } catch (error) {
        return { failure: failureOf(error), usd: 0 };
      }
      // Usage first: a rejected or partial document still cost a credit.
      // Only a usable page that omits its usage is assumed to cost one.
      const credits = response.credits;
      const usd = (credits ?? 0) * CONTEXT_USD_PER_CREDIT;
      const busy = busySchema.safeParse(response.json);
      if (response.status === 429 && credits === 0 && busy.success) {
        return {
          failure: "busy",
          usd,
          retryAfterMs: busy.data.error_data.retry_after_seconds * 1000,
        };
      }
      if (response.status === 408 || response.status === 504) {
        return { failure: "timeout", usd };
      }
      if (!response.ok) return { failure: "failed", usd };
      try {
        const data = contextSchema.parse(response.json);
        const html = usableHtml(url, data.metadata.finalUrl, data.html);
        // Context reports no origin status.
        return {
          page: { html, status: null },
          usd: (credits ?? 1) * CONTEXT_USD_PER_CREDIT,
        };
      } catch (error) {
        // Provider bodies can contain page data. Nothing raw is logged.
        return { failure: failureOf(error), usd };
      }
    };
  },
};
