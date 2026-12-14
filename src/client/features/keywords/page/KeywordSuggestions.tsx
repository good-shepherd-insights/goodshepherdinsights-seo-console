import { Link } from "@tanstack/react-router";
import {
  queryOptions,
  useMutation,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { SuggestedSearches } from "@/client/components/SuggestedSearches";
import { EmptyState } from "@/client/components/EmptyState";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { getErrorCode } from "@/client/lib/error-messages";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import {
  generateKeywordSuggestions,
  getKeywordSuggestions,
} from "@/serverFunctions/keywords";
import { KeywordSuggestionReason } from "@/shared/keyword-suggestions";

type KeywordSuggestionsData = Awaited<ReturnType<typeof getKeywordSuggestions>>;
type Suggestion = KeywordSuggestionsData["suggestions"][number];

// Most suggestions are the site's own topics, so only Search Console's are named.
const REASON_NOTES: Record<KeywordSuggestionReason, string | null> = {
  [KeywordSuggestionReason.CloseToTopThree]: "Close to top 3",
  [KeywordSuggestionReason.CloseToPageOne]: "Close to page 1",
  [KeywordSuggestionReason.FromYourSite]: null,
};

export const keywordSuggestionsQueryOptions = (projectId: string) =>
  queryOptions({
    queryKey: ["keywordSuggestions", projectId],
    queryFn: () => getKeywordSuggestions({ data: { projectId } }),
    // Topics change only when generated or edited in Prompt Research, which
    // refreshes this, and Search Console data daily.
    staleTime: 10 * 60_000,
  });

/** Short searches to run next, under Recent searches in the search card. */
export function KeywordSuggestions({
  projectId,
  query,
  suggestions,
  groupKeywords,
  afterRecentSearches,
}: {
  projectId: string;
  query: UseQueryResult<KeywordSuggestionsData>;
  /** The query's suggestions, minus searches already in Recent searches. */
  suggestions: Suggestion[];
  groupKeywords: boolean;
  afterRecentSearches: boolean;
}) {
  return (
    <SuggestedSearches
      items={suggestions.map((suggestion) => ({
        key: suggestion.keyword,
        label: suggestion.keyword,
        note: REASON_NOTES[suggestion.reason],
      }))}
      renderLink={(item, props) => (
        <Link
          from="/p/$projectId/keywords"
          to="/p/$projectId/keywords"
          params={{ projectId }}
          search={{
            q: item.label,
            grp: groupKeywords ? true : undefined,
          }}
          replace
          {...props}
        />
      )}
      afterRecentSearches={afterRecentSearches}
    >
      {query.isError ? (
        <QueryError
          error={query.error}
          fallback="We couldn't load suggestions."
          onRetry={() => void query.refetch()}
          isRetrying={query.isFetching}
          variant="inline"
        />
      ) : query.data?.canGenerate ? (
        <GenerateSuggestions projectId={projectId} />
      ) : null}
    </SuggestedSearches>
  );
}

function GenerateSuggestions({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const generate = useMutation({
    mutationFn: () => generateKeywordSuggestions({ data: { projectId } }),
    // The error shows inline above the button.
    meta: { errorToast: false },
    // Stay pending until the new topics load.
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: keywordSuggestionsQueryOptions(projectId).queryKey,
      }),
  });

  return (
    <EmptyState
      variant="plain"
      size="sm"
      icon={Sparkles}
      title="Get suggestions from your website"
      description={
        isHostedClientAuthMode()
          ? "We read your site and suggest topics to research. Uses a small amount of credits."
          : "We read your site and suggest topics to research."
      }
      action={
        // *:justify-center centers the error's button under its message.
        <div className="flex flex-col items-center gap-3 *:justify-center">
          {generate.isError ? (
            // The client only gets an error code, and an unreadable site
            // arrives as a bare validation error, so the copy names it.
            <QueryError
              cause={generate.error}
              fallback="We couldn't generate suggestions. Check that your website loads, then try again."
              variant="inline"
            />
          ) : null}
          {/* Trying again can't fix running out, so the credits button
              takes its place. */}
          {getErrorCode(generate.error) === "INSUFFICIENT_CREDITS" ? null : (
            <Button
              variant="outline"
              pending={generate.isPending}
              onClick={() => generate.mutate()}
            >
              Generate suggestions
            </Button>
          )}
        </div>
      }
    />
  );
}
