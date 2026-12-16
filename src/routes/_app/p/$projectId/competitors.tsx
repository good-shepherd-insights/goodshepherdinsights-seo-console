import { createFileRoute } from "@tanstack/react-router";
import { CompetitorsPage } from "@/client/features/competitors/CompetitorsPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/_app/p/$projectId/competitors")({
  head: () =>
    pageHead(
      "Competitors",
      "Compare your site with the competitors you added, side by side.",
    ),
  component: CompetitorsRoute,
});

function CompetitorsRoute() {
  const { projectId } = Route.useParams();
  return <CompetitorsPage key={projectId} projectId={projectId} />;
}
