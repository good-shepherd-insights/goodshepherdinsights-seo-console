import { pageHead } from "@/client/lib/pageHead";
import { queryClient } from "@/client/tanstack-db/queryClient";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import { createFileRoute } from "@tanstack/react-router";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { BingConnectionCard } from "@/client/features/bing/BingConnectionCard";
import { CrawlerAccessSettings } from "@/client/features/settings/CrawlerAccessSettings";
import { EmbedSettings } from "@/client/features/embeds/EmbedSettings";
import { GoogleWritePermissions } from "@/client/features/settings/GoogleWritePermissions";
import { IndexNowSettings } from "@/client/features/settings/IndexNowSettings";

export const Route = createFileRoute(
  "/_app/p/$projectId/settings/integrations",
)({
  head: () =>
    pageHead(
      "Integrations",
      "Connect Google Search Console, Analytics, and Bing to this project.",
    ),
  loader: ({ params }) => {
    // Start both database checks on link intent without holding up navigation.
    void queryClient.prefetchQuery(
      googleConnectionOptions("gsc", params.projectId),
    );
    void queryClient.prefetchQuery(
      googleConnectionOptions("ga4", params.projectId),
    );
  },
  component: ProjectIntegrationsRoute,
});

function ProjectIntegrationsRoute() {
  const { projectId } = Route.useParams();

  return (
    <div className="space-y-8">
      {/* The ids are the targets old #search-console / #google-analytics deep
          links are redirected to from the settings index. Each card's title
          names its integration, so the sections carry no heading. */}
      <section id="search-console" className="scroll-mt-6">
        <GoogleConnectionCard provider="gsc" projectId={projectId} />
      </section>

      <GoogleWritePermissions projectId={projectId} />

      <section id="google-analytics" className="scroll-mt-6">
        <GoogleConnectionCard provider="ga4" projectId={projectId} />
      </section>

      <section id="bing" className="scroll-mt-6">
        <BingConnectionCard projectId={projectId} />
      </section>

      <EmbedSettings projectId={projectId} />

      <IndexNowSettings projectId={projectId} />

      <CrawlerAccessSettings projectId={projectId} />
    </div>
  );
}
