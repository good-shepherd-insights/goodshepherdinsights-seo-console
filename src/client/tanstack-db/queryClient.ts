import { MutationCache, QueryClient } from "@tanstack/query-core";
import { showErrorToast } from "@/client/lib/errorToast";
import { getErrorCode } from "@/client/lib/error-messages";

declare module "@tanstack/query-core" {
  interface Register {
    mutationMeta: {
      // Set when the component shows the error itself (inline or in a catch).
      errorToast?: false;
    };
  }
}

export const queryClient = new QueryClient({
  // Every failed mutation shows a toast unless it has its own onError or opts
  // out through meta, so no failure is silent.
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.options.onError || mutation.meta?.errorToast === false) {
        return;
      }
      showErrorToast(error);
    },
  }),
  defaultOptions: {
    queries: {
      gcTime: 1000 * 60 * 60,
      staleTime: 1000 * 60 * 5, // 5 minutes — show cached data instantly, refetch in background after
      // A paid result not saved yet shows Run at once; a retry won't save it.
      retry: (failureCount, error) =>
        getErrorCode(error) !== "NOT_SAVED" && failureCount < 3,
    },
  },
});
