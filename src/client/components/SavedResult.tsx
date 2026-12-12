import {
  hashKey,
  partialMatchKey,
  useMutation,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/client/components/ui/button";
import { formatRelativeTimestamp } from "@/client/features/backlinks/backlinksPageUtils";
import { getErrorCode } from "@/client/lib/error-messages";
import { REFRESH_HEADER, SAVED_ONLY_HEADER } from "@/shared/saved-results";

// Queries a Refresh is re-running: their next fetch buys the result again.
const refreshing = new Set<string>();
// Queries a Run click is fetching: with nothing saved, they buy the result.
const running = new Set<string>();
// Key prefixes a submitted search opens: each one's next fetch may buy.
// shortcut: an armed search that finds its result cached stays armed until the next submit; clear it on settle if that ever buys twice.
let submitted: QueryKey[] = [];

/**
 * Pass to a saved result's server function call. Opening a result shows its
 * saved copy; inside a Refresh it sends the header that fetches it again.
 */
export function refreshHeaders({ queryKey }: { queryKey: QueryKey }) {
  return refreshing.has(hashKey(queryKey))
    ? { [REFRESH_HEADER]: "1" }
    : undefined;
}

/**
 * Pass to a paid result's server function call. Opening reads the saved copy
 * only (NOT_SAVED when there is none); only Run or Refresh fetches.
 */
export function paidHeaders(ctx: { queryKey: QueryKey }) {
  const armed = submitted.findIndex((prefix) =>
    partialMatchKey(ctx.queryKey, prefix),
  );
  if (armed >= 0) submitted.splice(armed, 1);
  if (armed >= 0 || running.has(hashKey(ctx.queryKey)))
    return refreshHeaders(ctx);
  return refreshHeaders(ctx) ?? { [SAVED_ONLY_HEADER]: "1" };
}

/**
 * Call from a search form's submit, with the key prefixes of the results it
 * opens: a submitted search is a click, so those fetch on a miss.
 */
export function runOnSubmit(prefixes: QueryKey[]) {
  submitted = prefixes;
}

/** A paid query that found no saved copy: show Run, not an error. */
export function isNotSaved(error: unknown) {
  return getErrorCode(error) === "NOT_SAVED";
}

/** Re-runs the shown queries under these keys as a Refresh. */
export function useRefresh(queryKeys: QueryKey[]) {
  return useRerun(queryKeys, refreshing);
}

/** Runs the shown paid queries under these keys: they fetch on a miss. */
function useRun(queryKeys: QueryKey[]) {
  return useRerun(queryKeys, running);
}

/** The Run that fetches a paid result nothing has saved yet. */
export function RunButton({
  queryKeys,
  credits,
  label,
}: {
  queryKeys: QueryKey[];
  /** The page's own estimate, when it has one. */
  credits?: number;
  /** The page's own wording, in place of Run. */
  label?: string;
}) {
  const run = useRun(queryKeys);
  return (
    <Button disabled={run.isPending} onClick={() => run.mutate()}>
      {label ?? (credits === undefined ? "Run" : `Run for ${credits} credits`)}
    </Button>
  );
}

function useRerun(queryKeys: QueryKey[], marks: Set<string>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const hashes = queryKeys.flatMap((queryKey) =>
        queryClient
          .getQueryCache()
          .findAll({ queryKey, type: "active" })
          .map((query) => query.queryHash),
      );
      for (const hash of hashes) marks.add(hash);
      // The mark stays on until the run settles, so its retries fetch too.
      try {
        await Promise.all(
          queryKeys.map((queryKey) =>
            queryClient.refetchQueries(
              { queryKey, type: "active" },
              { throwOnError: true },
            ),
          ),
        );
      } finally {
        for (const hash of hashes) marks.delete(hash);
      }
    },
  });
}

/** When a saved result was fetched, and the Refresh that buys it again. */
export function SavedStamp({
  savedAt,
  queryKeys,
  area,
}: {
  savedAt: string;
  queryKeys: QueryKey[];
  /** Where the result is for, named before the time. */
  area?: string | null;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className="text-sm whitespace-nowrap text-muted-foreground">
        {area ? `${area} · ` : ""}
        {savedLabel(savedAt)}
      </span>
      <SavedRefresh queryKeys={queryKeys} />
    </span>
  );
}

/** "Updated <when>", for a header's meta line. */
export function savedLabel(savedAt: string) {
  return `Updated ${formatRelativeTimestamp(savedAt)}`;
}

/** The Refresh alone, for headers that show the time in their meta line. */
export function SavedRefresh({
  queryKeys,
  compact,
}: {
  queryKeys: QueryKey[];
  /** Sized to sit beside small toolbar buttons. */
  compact?: boolean;
}) {
  const refresh = useRefresh(queryKeys);
  return (
    <Button
      variant="ghost"
      size={compact ? "icon-sm" : "icon"}
      className={compact ? undefined : "size-11"}
      aria-label="Refresh data"
      title="Refresh data"
      disabled={refresh.isPending}
      onClick={() => refresh.mutate()}
    >
      <RefreshCw className={refresh.isPending ? "animate-spin" : ""} />
    </Button>
  );
}
