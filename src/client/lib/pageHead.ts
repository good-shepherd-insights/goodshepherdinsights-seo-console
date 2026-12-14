import { PRODUCT_NAME } from "@/shared/branding";

/**
 * A page's title and description. The root route marks every page noindex;
 * a public page (sign-in, legal) lifts that and gets a link preview.
 * Page name first: browsers cut long tab titles from the end, so with several
 * tabs open a product-first title would make them all look the same.
 */
export function pageHead(
  pageName: string,
  description: string,
  options: { public?: boolean } = {},
) {
  const title = `${pageName} · ${PRODUCT_NAME}`;
  const preview = options.public
    ? [
        { name: "robots", content: "index, follow" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: PRODUCT_NAME },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "twitter:card", content: "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
      ]
    : [];
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...preview,
    ],
  };
}
