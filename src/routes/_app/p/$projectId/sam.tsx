import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { pageHead } from "@/client/lib/pageHead";
import { StatusScreen } from "@/client/components/StatusScreen";
import { SamChat } from "@/client/features/sam/SamChat";
import { SamPitch } from "@/client/features/sam/SamPitch";
import { useHasSam } from "@/client/features/sam/useHasSam";

const samSearchSchema = z.object({
  // Active session id. Omitted until a session is selected/created.
  s: z.string().optional(),
});

export const Route = createFileRoute("/_app/p/$projectId/sam")({
  head: () =>
    pageHead(
      "SAM",
      "Ask SAM about this project's search results and what to do next.",
    ),
  validateSearch: samSearchSchema,
  component: SamRoute,
});

function SamRoute() {
  const { projectId } = Route.useParams();
  const { s } = Route.useSearch();
  const hasSam = useHasSam();
  if (hasSam === undefined) return <StatusScreen pending />;
  if (!hasSam) {
    return (
      <div className="mx-auto w-full max-w-5xl px-5 py-8">
        <SamPitch projectId={projectId} />
      </div>
    );
  }
  return <SamChat projectId={projectId} activeSessionId={s} />;
}
