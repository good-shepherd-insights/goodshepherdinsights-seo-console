import { queryOptions } from "@tanstack/react-query";
import { getBingConnection } from "@/serverFunctions/bing";

export const bingConnectionOptions = (projectId: string) =>
  queryOptions({
    queryKey: ["bingConnection", projectId],
    queryFn: () => getBingConnection({ data: { projectId } }),
  });

/** Bing's totals cover every Bing vertical and its rows are weekly. */
export const BING_DATA_NOTE =
  "Bing totals include all Bing results (web, images, and news), so they won’t match Google one-for-one. Bing reports once a week, so the newest days show up later.";

/** Bare host of a site URL or project domain, for matching the two. */
export function bareHost(value: string) {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}
