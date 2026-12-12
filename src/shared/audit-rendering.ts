import { autumnSeoDataCreditsToUsd } from "@/shared/billing";
import { prices } from "@/shared/prices";

/**
 * Why a rendered audit can't start behind an Every App gateway: the Context
 * key is the gateway's, and optional in the manifest, so audits run
 * unrendered until an admin sets it once for every app. Plain text: it is
 * shown by ErrorState, toasts and MCP answers as is.
 */
export const GATEWAY_RENDERING_NOT_SET_UP_MESSAGE =
  "JavaScript rendering isn't set up on your Every App gateway yet. An owner or admin sets it with pnpm everyapp secret set CONTEXT_API_KEY.";

/**
 * Usage credits as the dollars users see everywhere else. Rounded up to the
 * cent, so an account holding the shown amount always covers the hold.
 */
function formatRenderingUsd(credits: number) {
  const cents = Math.ceil(autumnSeoDataCreditsToUsd(credits * 100));
  return `$${(cents / 100).toFixed(2)}`;
}

/** Why a hosted account cannot start a rendered audit of `maxPages` pages. */
export function renderingCreditsNeededText(maxPages: number) {
  return `Rendering up to ${maxPages.toLocaleString("en-US")} pages needs ${formatRenderingUsd(prices.auditRendering.credits({ maxPages }))} of credits available. Lower the page limit or add credits.`;
}

export const RENDERING_COST_NOTE =
  "Sites that block our browser need an advanced renderer. If the cost is higher than expected, it will stop.";

export function renderingCostText(maxPages: number) {
  return `Costs up to ${formatRenderingUsd(prices.auditRendering.credits({ maxPages }))}.`;
}

export function renderingEstimateText(maxPages: number) {
  return `${renderingCostText(maxPages)} ${RENDERING_COST_NOTE}`;
}
