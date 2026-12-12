import { useQuery } from "@tanstack/react-query";
import { refreshHeaders } from "@/client/components/SavedResult";
import { getDomainOverview } from "@/serverFunctions/domain";
import type { ResearchScope } from "@/shared/researchScope";

type Input = {
  projectId: string;
  domain: string;
  scope: ResearchScope;
  locationCode: number | undefined;
};

export function useDomainOverviewQuery(input: Input) {
  const trimmedDomain = input.domain.trim();

  return useQuery({
    enabled: trimmedDomain !== "",
    queryKey: [
      "domain-overview",
      input.projectId,
      trimmedDomain,
      input.scope,
      input.locationCode,
    ],
    queryFn: (ctx) =>
      getDomainOverview({
        headers: refreshHeaders(ctx),
        data: {
          projectId: input.projectId,
          domain: trimmedDomain,
          scope: input.scope,
          locationCode: input.locationCode,
        },
      }),
    staleTime: 5 * 60_000,
    // Billed: a failed fetch is never re-bought without the user asking.
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
}
