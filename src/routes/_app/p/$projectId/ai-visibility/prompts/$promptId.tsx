import { pageHead } from "@/client/lib/pageHead";
import { createFileRoute } from "@tanstack/react-router";
import { PromptHistoryPage } from "@/client/features/ai-visibility/PromptHistoryPage";
import { aiPromptHistoryQueryOptions } from "@/client/features/ai-visibility/shared";
import { queryClient } from "@/client/tanstack-db/queryClient";

export const Route = createFileRoute(
  "/_app/p/$projectId/ai-visibility/prompts/$promptId",
)({
  head: () =>
    pageHead(
      "Prompt history",
      "Every answer for one tracked prompt, and whether it mentioned or cited you.",
    ),
  loader: ({ params }) => {
    void queryClient.prefetchQuery(
      aiPromptHistoryQueryOptions(params.projectId, params.promptId),
    );
  },
  component: AiPromptHistoryRoute,
});

function AiPromptHistoryRoute() {
  const { projectId, promptId } = Route.useParams();
  return (
    <PromptHistoryPage
      key={`${projectId}:${promptId}`}
      projectId={projectId}
      promptId={promptId}
    />
  );
}
