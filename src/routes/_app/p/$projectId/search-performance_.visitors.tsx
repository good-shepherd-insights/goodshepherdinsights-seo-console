import { createFileRoute } from "@tanstack/react-router";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import { VisitorsPage } from "@/client/features/visitors/VisitorsPage";
import { pageHead } from "@/client/lib/pageHead";
import { queryClient } from "@/client/tanstack-db/queryClient";

// Under Search Insights in the nav: the path keeps that item active.
export const Route = createFileRoute(
  "/_app/p/$projectId/search-performance_/visitors",
)({
  head: () =>
    pageHead(
      "Visitors",
      "Who comes to your site and what they do there, from Google Analytics.",
    ),
  loader: ({ params }) => {
    void queryClient.prefetchQuery(
      googleConnectionOptions("ga4", params.projectId),
    );
  },
  component: VisitorsRoute,
});

function VisitorsRoute() {
  const { projectId } = Route.useParams();
  return <VisitorsPage key={projectId} projectId={projectId} />;
}
