import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { PageHeader } from "@/client/components/PageHeader";
import { QueryError } from "@/client/components/QueryState";
import { Badge } from "@/client/components/ui/badge";
import { Spinner } from "@/client/components/ui/spinner";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { googleConnectionOptions } from "@/client/features/integrations/googleProviders";
import { LiveVisitorsCard } from "@/client/features/visitors/LiveVisitorsCard";
import { ReportBuilderCard } from "@/client/features/visitors/ReportBuilderCard";

/** Visitors: Google Analytics live view and report builder. Nothing on this
 *  page reads Google Analytics until the user asks. */
export function VisitorsPage({ projectId }: { projectId: string }) {
  const connectionQuery = useQuery(googleConnectionOptions("ga4", projectId));
  const connection = connectionQuery.data;

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Visitors"
          description="Who comes to your site and what they do there, from Google Analytics."
          actions={
            connection?.connected ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <Badge variant="success">
                  <Check data-icon="inline-start" />
                  Connected
                </Badge>
                <span className="text-muted-foreground">
                  Google Analytics · {connection.property}
                </span>
                <Link
                  to="/p/$projectId/settings/integrations"
                  params={{ projectId }}
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                >
                  Change
                </Link>
              </div>
            ) : null
          }
        />
        {connectionQuery.isPending ? (
          <Spinner />
        ) : !connection ? (
          <QueryError
            error={connectionQuery.error}
            fallback="Failed to load the Google Analytics connection"
            onRetry={() => void connectionQuery.refetch()}
            isRetrying={connectionQuery.isFetching}
          />
        ) : !connection.connected ? (
          <div className="max-w-2xl">
            <GoogleConnectionCard
              provider="ga4"
              projectId={projectId}
              prominent
            />
          </div>
        ) : (
          <>
            <LiveVisitorsCard projectId={projectId} />
            <ReportBuilderCard
              projectId={projectId}
              property={connection.property ?? "this property"}
            />
          </>
        )}
      </div>
    </div>
  );
}
