import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CardShell } from "@/client/components/CardShell";
import { PermissionHint } from "@/client/components/PermissionHint";
import { QueryError } from "@/client/components/QueryState";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Skeleton } from "@/client/components/ui/skeleton";
import { GoogleLinkErrorAlert } from "@/client/features/integrations/GoogleLinkErrorAlert";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { disconnectBing, startBingLink } from "@/serverFunctions/bing";
import { PRODUCT_NAME } from "@/shared/branding";
import { BingSitePicker } from "./BingSitePicker";
import { bingConnectionOptions } from "./bingQueries";

/** Connects one project to Bing Webmaster Tools through Bing's own sign-in
 *  (read-only): sign in, pick the site, change it, or disconnect. */
export function BingConnectionCard({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const connectionQuery = useQuery(bingConnectionOptions(projectId));
  const project = useQuery(projectsQueryOptions()).data?.find(
    (entry) => entry.id === projectId,
  );
  const projectName = project?.name ?? "this project";
  // null: open the picker while a linked project has no site yet.
  const [changing, setChanging] = useState<boolean | null>(null);
  const [confirmDrop, setConfirmDrop] = useState(false);

  const link = useMutation({
    meta: { errorToast: false },
    mutationFn: () =>
      startBingLink({
        data: { projectId, callbackURL: window.location.href },
      }),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });
  const drop = useMutation({
    meta: { errorToast: false },
    mutationFn: () => disconnectBing({ data: { projectId } }),
    onSuccess: () => {
      setConfirmDrop(false);
      void queryClient.invalidateQueries({
        queryKey: bingConnectionOptions(projectId).queryKey,
      });
      void queryClient.invalidateQueries({
        queryKey: ["bingReport", projectId],
      });
      toast.success(
        "Bing is disconnected. Nothing changed in Bing Webmaster Tools.",
      );
    },
  });

  const connection = connectionQuery.data;
  // The browser stays on the page until Bing's sign-in loads.
  const linking = link.isPending || link.isSuccess;
  const connected = Boolean(connection?.siteUrl);
  const canManage = connection?.canManage === true;
  const picking =
    canManage && Boolean(connection?.linked) && (changing ?? !connected);
  const pill = !connection
    ? null
    : !connection.configured
      ? "Not available"
      : connected
        ? "Connected"
        : connection.linked
          ? "Setup required"
          : "Not connected";

  return (
    <CardShell
      title="Bing Webmaster Tools"
      action={
        pill ? (
          <Badge
            variant={
              pill === "Connected"
                ? "success"
                : pill === "Setup required"
                  ? "warning"
                  : "outline"
            }
          >
            <span className="size-1.5 rounded-full bg-current" />
            {pill}
          </Badge>
        ) : null
      }
    >
      <GoogleLinkErrorAlert provider="bing" className="mb-4" />
      {connectionQuery.isPending ? (
        <div
          role="status"
          aria-label="Loading connection"
          className="space-y-3"
        >
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-9 w-24" />
        </div>
      ) : !connection ? (
        <QueryError
          error={connectionQuery.error}
          fallback="Couldn't check this project's Bing connection."
          onRetry={() => void connectionQuery.refetch()}
          isRetrying={connectionQuery.isFetching}
        />
      ) : picking ? (
        <BingSitePicker
          projectId={projectId}
          projectName={projectName}
          projectDomain={project?.domain ?? null}
          currentSite={connection.siteUrl}
          onDone={() => setChanging(false)}
          onRelink={() => link.mutate()}
          linking={linking}
        />
      ) : connected ? (
        <div className="space-y-4">
          <div className="min-w-0 space-y-1">
            <p className="break-words text-sm font-semibold">
              {connection.siteUrl}
            </p>
            <p className="text-sm text-muted-foreground">
              Connected through Bing sign-in · {PRODUCT_NAME} can read Bing
              Webmaster Tools
            </p>
            <p className="text-sm text-muted-foreground">
              Bing reports once a week, so new numbers show up weekly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <Link
                  to="/p/$projectId/search-performance"
                  params={{ projectId }}
                  search={{ engine: "bing" }}
                />
              }
            >
              See Bing in Search Insights
            </Button>
            {canManage ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setChanging(true)}
                >
                  Change site
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  aria-expanded={confirmDrop}
                  onClick={() => setConfirmDrop((open) => !open)}
                >
                  Disconnect
                </Button>
              </>
            ) : null}
          </div>
          {confirmDrop ? (
            <div
              role="group"
              aria-label="Disconnect Bing?"
              className="space-y-3 rounded-lg border border-destructive/50 p-4 text-sm"
            >
              <p className="font-medium">Disconnect Bing from {projectName}?</p>
              <p className="text-muted-foreground">
                {PRODUCT_NAME} stops reading Bing for this project. Nothing
                changes in Bing Webmaster Tools, and you can connect again
                anytime.
              </p>
              {drop.error ? (
                <p role="alert" className="text-destructive">
                  {getStandardErrorMessage(drop.error)}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-1">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={drop.isPending}
                  onClick={() => drop.mutate()}
                >
                  {drop.isPending ? "Disconnecting…" : "Yes, disconnect"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDrop(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p>
            See the searches and pages that bring people to you from Bing, plus
            the crawl problems Bing found on your site.
          </p>
          {connection.configured ? (
            <>
              <p className="text-muted-foreground">
                Bing opens its own sign-in page. Use the account you sign in to
                Bing Webmaster Tools with, then press Allow. {PRODUCT_NAME} only
                reads your Bing data and never changes anything in Bing. You can
                disconnect anytime.
              </p>
              {canManage ? (
                <Button
                  size="sm"
                  disabled={linking}
                  onClick={() => link.mutate()}
                >
                  {linking ? "Opening Bing…" : "Connect Bing"}
                </Button>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground">
              Connecting Bing isn't available here yet. Whoever runs this site
              has to add a Bing sign-in first.
            </p>
          )}
        </div>
      )}
      {connection && connection.configured && !canManage ? (
        <PermissionHint
          action="change this project's connection"
          className="mt-3"
        />
      ) : null}
    </CardShell>
  );
}
