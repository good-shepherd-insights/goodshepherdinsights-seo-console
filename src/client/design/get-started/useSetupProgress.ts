import { useQuery } from "@tanstack/react-query";
import { useAgentStatuses } from "@/client/features/agents/useAgentStatuses";
import { useProjectAnswers } from "@/client/design/dashboard/useProjectAnswers";
import { getDashboardSetup } from "@/serverFunctions/dashboard";
import type { DashboardSetupStepId } from "@/types/schemas/dashboard";
import { SETUP_CARDS, SETUP_STEPS } from "./setupSteps";

export const dashboardSetupKey = (projectId: string) =>
  ["dashboardSetup", projectId] as const;

/**
 * Where Get started stands: which steps are done, from the project's own
 * answers, its tools' stored results and the person's agent connections.
 * Shared by the Get started page, its navbar item and the dashboard panel.
 */
export function useSetupProgress(projectId: string) {
  const setupQuery = useQuery({
    queryKey: dashboardSetupKey(projectId),
    queryFn: () => getDashboardSetup({ data: { projectId } }),
    // Steps finish on the tools' own pages: recheck on every return.
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  const answers = useProjectAnswers(projectId);
  const agents = useAgentStatuses();
  const setup = setupQuery.data;
  const current = answers.answers;
  const agentConnected = agents.statuses.some(
    (status) => status.status === "connected",
  );

  const isDone = (id: DashboardSetupStepId) => {
    if (!setup || !current) return false;
    if (id === "website") return Boolean(current.website);
    if (id === "business")
      return Boolean(current.business_overview.trim() || current.competitors);
    if (id === "agent") return agentConnected;
    const step = SETUP_STEPS.find((entry) => entry.id === id);
    return step ? step.cards.every((card) => setup.ready[card]) : false;
  };

  const doneCount = SETUP_STEPS.filter((step) => isDone(step.id)).length;
  // Steps neither done nor skipped. Skips are stored on the server, per person and project.
  const open = SETUP_STEPS.filter(
    (step) => !isDone(step.id) && !setup?.skipped.includes(step.id),
  );
  const cardsReady = setup
    ? SETUP_CARDS.filter((card) => setup.ready[card.id]).length
    : 0;

  return {
    setupQuery,
    setup,
    answers,
    isDone,
    doneCount,
    leftCount: SETUP_STEPS.length - doneCount,
    /** The next step neither done nor skipped; none once every step is settled. */
    nextOpen: open[0],
    openCount: open.length,
    cardsReady,
    loaded: Boolean(setup && current),
  };
}
