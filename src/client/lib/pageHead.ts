import { DASHBOARD_URL, PRODUCT_NAME } from "@/shared/branding";

const PREVIEW_IMAGE = `${DASHBOARD_URL}/og-image.png`;

/**
 * A page's title and description. The root route marks every page noindex;
 * a public page (sign-in, legal) passes its path to lift that and get a
 * canonical link and a link preview. Page name first: browsers cut long tab
 * titles from the end, so a product-first title would make tabs look the same.
 */
export function pageHead(
  pageName: string,
  description: string,
  options: { publicPath?: string } = {},
) {
  const title = `${pageName} · ${PRODUCT_NAME}`;
  const meta = [{ title }, { name: "description", content: description }];
  if (!options.publicPath) return { meta };

  const url = `${DASHBOARD_URL}${options.publicPath}`;
  const imageAlt = `${PRODUCT_NAME}: audit your website, research keywords and track your Google rankings`;
  return {
    meta: [
      ...meta,
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: PRODUCT_NAME },
      { property: "og:url", content: url },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: PREVIEW_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: imageAlt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: PREVIEW_IMAGE },
      { name: "twitter:image:alt", content: imageAlt },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
