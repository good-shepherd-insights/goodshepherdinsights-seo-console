import { useQuery } from "@tanstack/react-query";
import { Button } from "@/client/components/ui/button";
import { keywordSuggestionsQueryOptions } from "@/client/features/keywords/page/KeywordSuggestions";
import { projectContextQueryKey } from "@/client/features/projects/project-context/shared";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { getProjectContext } from "@/serverFunctions/projectContext";

const MAX_CHIPS = 8;

/**
 * Searches to suggest: Search Console's near-wins, then the project's saved
 * topics. Free to read; a project with neither gets none.
 */
export function useKeywordSuggestions(projectId: string) {
  const { data } = useQuery(keywordSuggestionsQueryOptions(projectId));
  return (data?.suggestions ?? [])
    .slice(0, MAX_CHIPS)
    .map(({ keyword }) => keyword);
}

/** The project's website, saved competitors and brand. Database reads only. */
export function useSiteSuggestions(projectId: string) {
  const projects = useQuery(projectsQueryOptions());
  // Same cache entry as the Context page and useProjectAnswers.
  const context = useQuery({
    queryKey: projectContextQueryKey(projectId),
    queryFn: () => getProjectContext({ data: { projectId } }),
  });
  return {
    domain:
      projects.data?.find((project) => project.id === projectId)?.domain ??
      null,
    competitors: (context.data?.competitors ?? [])
      .slice(0, MAX_CHIPS)
      .map(({ domain }) => domain),
    brand: context.data?.brandName ?? null,
  };
}

/** Clickable suggestions under an input. Renders nothing without any. */
export function SuggestionChips({
  items,
  onPick,
  disabled,
}: {
  items: string[];
  onPick: (item: string) => void;
  disabled?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Suggestions" className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onPick(item)}
          >
            {item}
          </Button>
        </li>
      ))}
    </ul>
  );
}
