import {
  createFileRoute,
  stripSearchParams,
  useNavigate,
} from "@tanstack/react-router";
import { SearchPerformancePage } from "@/client/features/search-performance/SearchPerformancePage";
import { BingView } from "@/client/features/bing/BingView";
import { SearchEngineSwitch } from "@/client/features/bing/SearchEngineSwitch";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import {
  SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
  searchPerformanceSearchSchema,
} from "@/types/schemas/search-performance";
import { pageHead } from "@/client/lib/pageHead";
import { queryClient } from "@/client/tanstack-db/queryClient";

export const Route = createFileRoute("/_app/p/$projectId/search-performance")({
  head: () =>
    pageHead(
      "Search Insights",
      "Your site's clicks, impressions, CTR and position from Google Search Console.",
    ),
  validateSearch: searchPerformanceSearchSchema,
  loader: ({ params }) => {
    // Without Search Console, the report is replaced by the connect card,
    // which needs this check: start it alongside the report, not after it.
    void queryClient.prefetchQuery(
      googleConnectionOptions("gsc", params.projectId),
    );
  },
  search: {
    middlewares: [
      stripSearchParams({
        engine: "google",
        tab: "striking",
        scope: "overall",
        range: "last_28_days",
        page: 1,
        size: SEARCH_PERFORMANCE_DEFAULT_PAGE_SIZE,
      }),
    ],
  },
  component: SearchPerformanceRoute,
});

function SearchPerformanceRoute() {
  const { projectId } = Route.useParams();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const engine = search.engine ?? "google";
  const engineSwitch = (
    <SearchEngineSwitch
      value={engine}
      onChange={(next) =>
        void navigate({ search: (prev) => ({ ...prev, engine: next }) })
      }
    />
  );
  if (engine !== "google") {
    return (
      <BingView
        projectId={projectId}
        engine={engine}
        engineSwitch={engineSwitch}
      />
    );
  }
  return (
    <SearchPerformancePage
      projectId={projectId}
      search={search}
      engineSwitch={engineSwitch}
      onSearchChange={(update) => {
        void navigate({
          search: (prev) => ({ ...prev, ...update }),
          replace: true,
        });
      }}
    />
  );
}
