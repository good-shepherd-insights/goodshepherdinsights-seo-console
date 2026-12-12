import { useQuery } from "@tanstack/react-query";
import { getKeywordArea } from "@/serverFunctions/keywords";

const keywordAreaKey = (projectId: string) =>
  ["keywordArea", projectId] as const;

/**
 * Where a new search starts, kept per project on the server: the last search's
 * country and area, else the project's market and the business's state.
 */
export function useKeywordArea(projectId: string) {
  return useQuery({
    queryKey: keywordAreaKey(projectId),
    queryFn: () => getKeywordArea({ data: { projectId } }),
  });
}
