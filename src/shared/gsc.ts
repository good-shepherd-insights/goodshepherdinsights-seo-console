import { DASHBOARD_URL, PRODUCT_NAME } from "@/shared/branding";
/** Better Auth providerId for the incremental Google Search Console connection.
 *  Kept in `shared` so both server (auth config, GSC client) and client (connect
 *  button) can reference it without importing the server-only auth config. */
export const GSC_OAUTH_PROVIDER_ID = "google-search-console";

export const GSC_DATA_SCOPE =
  "https://www.googleapis.com/auth/webmasters.readonly";

export const GSC_OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  GSC_DATA_SCOPE,
] as const;

export const GSC_SELF_HOSTED_SETUP_DOCS_URL = `${DASHBOARD_URL}/support`;

/** Values of the `brandedClassification` dimension, as Google returns them. */
export const GSC_BRANDED_CLASSIFICATIONS = ["BRANDED", "NON_BRANDED"] as const;
export type GscBrandedClassification =
  (typeof GSC_BRANDED_CLASSIFICATIONS)[number];

/** Values of the `scope` parameter on Search Console's `searchAnalytics.query`. */
export const GSC_SEARCH_SCOPES = ["overall", "generativeAi"] as const;
export type GscSearchScope = (typeof GSC_SEARCH_SCOPES)[number];

/** Platform metadata returned on `sites.list` / `sites.get` for platform properties. */
export type GscPlatformProperty = {
  platform: string;
  handle?: string;
};

const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
};

/** Human-readable name for a platform property (e.g. "YouTube · @handle"). */
export function formatGscPlatformLabel(
  platformProperty?: {
    platform?: string | null;
    handle?: string | null;
  } | null,
): string | null {
  const rawPlatform = platformProperty?.platform?.trim();
  if (!rawPlatform) return null;
  const label =
    PLATFORM_LABELS[rawPlatform.toLowerCase()] ??
    rawPlatform.charAt(0).toUpperCase() + rawPlatform.slice(1);
  const handle = platformProperty?.handle?.trim();
  return handle ? `${label} · ${handle}` : label;
}

/**
 * Write permissions asked for one at a time, only when the user presses
 * Allow (Google incremental authorization). `sitemap` submits sitemaps;
 * `indexing` sends Indexing API notifications for job and livestream pages.
 */
export const GOOGLE_WRITE_SCOPES = {
  sitemap: "https://www.googleapis.com/auth/webmasters",
  indexing: "https://www.googleapis.com/auth/indexing",
} as const;
export type GoogleWriteKind = keyof typeof GOOGLE_WRITE_SCOPES;

/**
 * The attestation the user ticks before a write. The version is stored with
 * every attempt; change it whenever the wording changes. `{site}` is the
 * property's domain.
 */
export const GOOGLE_WRITE_ATTESTATIONS = {
  sitemap: {
    version: "sitemap-2026-12-14",
    text: `I confirm I own or manage {site} and have the right to submit this sitemap, and that it lists only this site's pages. I understand a false submission can get my account removed from ${PRODUCT_NAME}.`,
  },
  indexing: {
    version: "indexing-2026-12-14",
    text: `I confirm I own or manage this website and have the right to submit this page, and that it really is a job posting or livestream page. I understand a false submission can get my account removed from ${PRODUCT_NAME}.`,
  },
} as const;

/** One submit per property (sitemaps) or per page (Indexing API) per window. */
export const GOOGLE_WRITE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The bare domain of a Search Console property, for copy. */
export function gscPropertyDomain(siteUrl: string): string {
  if (siteUrl.startsWith("sc-domain:")) return siteUrl.slice(10);
  try {
    return new URL(siteUrl).hostname.replace(/^www\./, "");
  } catch {
    return siteUrl;
  }
}
