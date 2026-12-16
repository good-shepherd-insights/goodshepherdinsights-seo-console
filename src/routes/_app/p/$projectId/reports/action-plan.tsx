import { createFileRoute } from "@tanstack/react-router";
import { ActionPlanPage } from "@/client/features/action-plan/ActionPlanPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/_app/p/$projectId/reports/action-plan")({
  head: () =>
    pageHead(
      "Action plan",
      "The fixes for this site in order, from its audit and tracked results.",
    ),
  component: ActionPlanRoute,
});

function ActionPlanRoute() {
  const { projectId } = Route.useParams();
  return <ActionPlanPage key={projectId} projectId={projectId} />;
}
