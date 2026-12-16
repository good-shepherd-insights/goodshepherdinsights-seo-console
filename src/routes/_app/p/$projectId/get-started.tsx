import { createFileRoute } from "@tanstack/react-router";
import { GetStartedPage } from "@/client/design/get-started/GetStartedPage";
import { pageHead } from "@/client/lib/pageHead";
import leafletCss from "leaflet/dist/leaflet.css?url";
import localRankMapCss from "@/client/features/local-seo/local-rank-map.css?url";
import { distanceUnitQueryOptions } from "@/client/features/settings/distanceUnitQueries";
import { queryClient } from "@/client/tanstack-db/queryClient";

export const Route = createFileRoute("/_app/p/$projectId/get-started")({
  // The Local SEO step embeds the tracker's maps and distances.
  head: () => ({
    ...pageHead(
      "Get started",
      "The first steps to set up this project: audit, keywords, tracking and connections.",
    ),
    links: [
      { rel: "stylesheet", href: leafletCss },
      { rel: "stylesheet", href: localRankMapCss },
    ],
  }),
  loader: () => queryClient.ensureQueryData(distanceUnitQueryOptions()),
  component: GetStartedRoute,
});

function GetStartedRoute() {
  const { projectId } = Route.useParams();
  return <GetStartedPage key={projectId} projectId={projectId} />;
}
