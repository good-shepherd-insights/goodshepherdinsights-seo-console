import { AppError } from "@/server/lib/errors";
import { renderInvalidTarget } from "@/shared/errors";
import type { RenderUsage } from "@/shared/prices";
import { isCrawlableUrl } from "../url-policy";
import { cloudflareRenderer } from "./cloudflare";
import { contextRenderer } from "./context";
import {
  RenderError,
  type RenderFailure,
  type RenderOutcome,
  type RenderedPage,
  type RenderProvider,
} from "./types";

/** Tried in order: each renders only what the ones before it could not. */
const RENDER_PROVIDERS: readonly RenderProvider[] = [
  cloudflareRenderer,
  contextRenderer,
];

/** A busy wait never exceeds this, whatever the provider asks. */
const MAX_BUSY_WAIT_MS = 10_000;

/** Whether this deployment has any renderer configured. */
export async function hasRenderer(): Promise<boolean> {
  for (const provider of RENDER_PROVIDERS) {
    if (await provider.connect()) return true;
  }
  return false;
}

/** Runs at most `slots` calls at once, the rest in arrival order. */
function gate(slots: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= slots) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

/**
 * A page renderer for one crawl chunk: the connected providers in order, each
 * held to its own concurrency and busy-retry policy. With none connected every
 * render fails. Adds what every attempt cost to `usage.usd`; `maxUsdPerPage`
 * is the most one page can cost, every connected provider tried once.
 */
export async function createRenderer(options: {
  auditId?: string;
  usage: RenderUsage;
}): Promise<{
  render: (url: string) => Promise<RenderedPage>;
  maxUsdPerPage: number;
}> {
  const chain: {
    provider: RenderProvider;
    render: (url: string) => Promise<RenderOutcome>;
    slot: ReturnType<typeof gate>;
  }[] = [];
  for (const provider of RENDER_PROVIDERS) {
    const attempt = await provider.connect();
    if (attempt) {
      chain.push({
        provider,
        render: attempt,
        slot: gate(provider.concurrency),
      });
    }
  }
  const maxUsdPerPage = chain.reduce(
    (sum, { provider }) => sum + provider.maxUsdPerAttempt,
    0,
  );

  const renderPage = async (url: string) => {
    if (
      !isCrawlableUrl(url) ||
      new URL(url).username ||
      new URL(url).password
    ) {
      throw new AppError(renderInvalidTarget.code, renderInvalidTarget.message);
    }
    let failure: RenderFailure = "failed";
    for (const { provider, render, slot } of chain) {
      for (let attempt = 0; ; attempt++) {
        const outcome = await slot(() => render(url));
        options.usage.usd += outcome.usd;
        console.info("site_audit:render", {
          auditId: options.auditId,
          provider: provider.id,
          outcome: "page" in outcome ? "ok" : outcome.failure,
        });
        if ("page" in outcome) return outcome.page;
        failure = outcome.failure;
        if (failure !== "busy" || attempt >= provider.busyRetries) break;
        const waitMs = Math.min(
          outcome.retryAfterMs ?? 1_000,
          MAX_BUSY_WAIT_MS,
        );
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
    throw new RenderError(failure);
  };
  return { render: renderPage, maxUsdPerPage };
}
