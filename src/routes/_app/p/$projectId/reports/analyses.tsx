import { createFileRoute } from "@tanstack/react-router";
import { AnalysesLibrary } from "@/client/features/analyses/AnalysesLibrary";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/_app/p/$projectId/reports/analyses")({
  head: () =>
    pageHead(
      "Ready-made analyses",
      "Analyses of your saved Search Console and Google Analytics history, for reports and the dashboard.",
    ),
  component: AnalysesPage,
});

function AnalysesPage() {
  const { projectId } = Route.useParams();
  return <AnalysesLibrary projectId={projectId} />;
}
