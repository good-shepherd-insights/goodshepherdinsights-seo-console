import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileText, Search, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/client/components/PageHeader";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { Card, CardContent } from "@/client/components/ui/card";
import { Skeleton } from "@/client/components/ui/skeleton";
import { getBingReport } from "@/serverFunctions/bing";
import { getSearchPerformanceReport } from "@/serverFunctions/searchPerformance";
import { PRODUCT_NAME } from "@/shared/branding";
import type { SearchEngine } from "@/types/schemas/search-performance";
import { BingReport } from "./BingReport";
import { BING_DATA_NOTE, bingConnectionOptions } from "./bingQueries";

const numberFormat = new Intl.NumberFormat("en-US");
// Same filters as the Google view's default, so the two share one cache entry.
const GOOGLE_DEFAULT_FILTERS = {
  searchType: "web",
  searchScope: "overall",
  dateRange: "last_28_days",
} as const;

const PITCH = [
  {
    icon: Search,
    title: "Queries",
    text: "The searches on Bing that showed your site, with clicks and how high you appeared.",
  },
  {
    icon: FileText,
    title: "Pages",
    text: "Which of your pages people open from Bing, and which ones Bing shows most.",
  },
  {
    icon: TriangleAlert,
    title: "Crawl problems Bing found",
    text: "Pages Bing couldn't open or read, like broken links or blocked pages, so you know what to fix.",
  },
];

function ConnectLink({
  projectId,
  primary,
}: {
  projectId: string;
  primary?: boolean;
}) {
  return (
    <Button
      variant={primary ? "default" : "outline"}
      size="sm"
      nativeButton={false}
      render={
        <Link
          to="/p/$projectId/settings/integrations"
          params={{ projectId }}
          hash="bing"
        />
      }
    >
      Connect Bing
    </Button>
  );
}

function BingNotConnected({ projectId }: { projectId: string }) {
  return (
    <Card size="lg">
      <CardContent className="space-y-4">
        <h2 className="text-lg font-medium">Bing isn't connected yet</h2>
        <p className="text-sm">
          Connect Bing Webmaster Tools to see how people find your site on Bing,
          next to what Google shows you. Here's what Bing adds:
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {PITCH.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="space-y-2 rounded-lg border border-border p-4"
            >
              <Icon className="size-5 text-primary" aria-hidden />
              <h3 className="text-sm font-medium">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Site not in Bing yet? Bing can copy it over from Google Search Console
          in one step. We'll show you how when you connect.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <ConnectLink projectId={projectId} primary />
          <span className="text-sm text-muted-foreground">
            You sign in on Bing’s own page. {PRODUCT_NAME} only reads your Bing
            data.
          </span>
        </div>
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          {BING_DATA_NOTE}
        </p>
      </CardContent>
    </Card>
  );
}

function Totals({
  clicks,
  impressions,
}: {
  clicks?: string;
  impressions?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {(
        [
          ["Clicks", clicks],
          ["Impressions", impressions],
        ] as const
      ).map(([name, value]) => (
        <div key={name}>
          <div className="text-sm text-muted-foreground">{name}</div>
          {value === undefined ? (
            <Skeleton className="mt-2 h-5 w-3/5" />
          ) : (
            <div className="mt-1 text-xl font-semibold tabular-nums">
              {value}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * The Bing and Both views of Search Performance. Bing is read when the person
 * opens one of them, never in the background.
 */
export function BingView({
  projectId,
  engine,
  engineSwitch,
}: {
  projectId: string;
  engine: Exclude<SearchEngine, "google">;
  engineSwitch: ReactNode;
}) {
  const connectionQuery = useQuery(bingConnectionOptions(projectId));
  const connected = Boolean(connectionQuery.data?.siteUrl);
  const reportQuery = useQuery({
    queryKey: ["bingReport", projectId],
    queryFn: () => getBingReport({ data: { projectId } }),
    enabled: connected,
    // Bing updates weekly; an hour-old read is current.
    staleTime: 60 * 60 * 1_000,
  });
  const googleQuery = useQuery({
    queryKey: ["searchPerformance", projectId, GOOGLE_DEFAULT_FILTERS],
    queryFn: () =>
      getSearchPerformanceReport({
        data: { projectId, ...GOOGLE_DEFAULT_FILTERS },
      }),
    enabled: engine === "both",
  });
  const result = reportQuery.data;
  const report = result?.status === "ok" ? result.data : null;
  const reconnect = result?.status === "reconnect";
  const google = googleQuery.data;

  const bingState = connectionQuery.isPending ? (
    <Skeleton className="h-40 w-full" />
  ) : connectionQuery.isError ? (
    <QueryError
      error={connectionQuery.error}
      fallback="Couldn't check the Bing connection."
      onRetry={() => void connectionQuery.refetch()}
    />
  ) : !connected ? null : reportQuery.isError ? (
    <QueryError
      error={reportQuery.error}
      fallback="Couldn't read Bing."
      onRetry={() => void reportQuery.refetch()}
      isRetrying={reportQuery.isFetching}
    />
  ) : reconnect ? (
    <Card size="lg">
      <CardContent className="space-y-3 text-sm">
        <p>
          Bing needs you to sign in again before it shares this site's data.
        </p>
        <ConnectLink projectId={projectId} />
      </CardContent>
    </Card>
  ) : undefined;

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <PageHeader
          title="Search Performance"
          description={
            engine === "bing"
              ? "See your site's clicks, impressions, and crawl problems from Bing Webmaster Tools."
              : "Compare what Google and Bing show for your site."
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <Link
                  to="/p/$projectId/settings/integrations"
                  params={{ projectId }}
                />
              }
            >
              Connections
            </Button>
          }
        />
        {engineSwitch}
        {engine === "bing" ? (
          bingState === null ? (
            <BingNotConnected projectId={projectId} />
          ) : (
            (bingState ?? (
              <>
                {reportQuery.isPending ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    Reading from Bing…
                  </p>
                ) : null}
                <BingReport report={report} />
              </>
            ))
          )
        ) : (
          <Card size="lg">
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-lg font-medium">Google and Bing totals</h2>
                <span className="text-sm text-muted-foreground">
                  Last 28 days
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <div>
                    <h3 className="font-medium">Google</h3>
                    <p className="text-sm text-muted-foreground">
                      Search Console
                    </p>
                  </div>
                  {googleQuery.isError ? (
                    <QueryError
                      error={googleQuery.error}
                      fallback="Couldn't read Search Console."
                      onRetry={() => void googleQuery.refetch()}
                    />
                  ) : google && !google.connected ? (
                    <>
                      <Totals
                        clicks="Not connected"
                        impressions="Not connected"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={
                          <Link
                            to="/p/$projectId/settings/integrations"
                            params={{ projectId }}
                          />
                        }
                      >
                        Connect Search Console
                      </Button>
                    </>
                  ) : (
                    <Totals
                      clicks={
                        google
                          ? numberFormat.format(google.totals.clicks)
                          : undefined
                      }
                      impressions={
                        google
                          ? numberFormat.format(google.totals.impressions)
                          : undefined
                      }
                    />
                  )}
                </div>
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <div>
                    <h3 className="font-medium">Bing</h3>
                    <p className="break-all text-sm text-muted-foreground">
                      Bing Webmaster Tools
                      {connectionQuery.data?.siteUrl
                        ? ` · ${connectionQuery.data.siteUrl}`
                        : ""}
                    </p>
                  </div>
                  {bingState === null ? (
                    <>
                      <Totals
                        clicks="Not connected"
                        impressions="Not connected"
                      />
                      <ConnectLink projectId={projectId} />
                    </>
                  ) : (
                    (bingState ?? (
                      <>
                        <Totals
                          clicks={
                            report
                              ? numberFormat.format(report.summary.clicks)
                              : undefined
                          }
                          impressions={
                            report
                              ? numberFormat.format(report.summary.impressions)
                              : undefined
                          }
                        />
                        {reportQuery.isPending ? (
                          <p role="status" className="text-sm text-primary">
                            Reading from Bing…
                          </p>
                        ) : null}
                      </>
                    ))
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{BING_DATA_NOTE}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
