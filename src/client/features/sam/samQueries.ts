import { queryOptions } from "@tanstack/react-query";
import { queryClient } from "@/client/tanstack-db";

export const samSessionsQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: ["samSessions", projectId],
    // Imported when the query runs, like billingAccountQueryOptions: SAM's
    // card buttons import this module everywhere.
    queryFn: async () => {
      const { listSamSessions } = await import("@/serverFunctions/sam");
      return listSamSessions({ data: { projectId } });
    },
  });

export function invalidateSamSessions(projectId: string) {
  return queryClient.invalidateQueries({
    queryKey: samSessionsQueryOptions(projectId).queryKey,
  });
}
