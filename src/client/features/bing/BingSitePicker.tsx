import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { QueryError } from "@/client/components/QueryState";
import { Spinner } from "@/client/components/Spinner";
import { Button } from "@/client/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/client/components/ui/combobox";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { listBingSites, setBingSite } from "@/serverFunctions/bing";
import { bareHost, bingConnectionOptions } from "./bingQueries";

type Site = { siteUrl: string; verified: boolean };

/**
 * Pick the project's site from the signed-in Bing account, like the Search
 * Console property picker. An empty account, or "My site isn't in this
 * list", shows how to import the site from Search Console.
 */
export function BingSitePicker({
  projectId,
  projectName,
  projectDomain,
  currentSite,
  onDone,
  onRelink,
  linking,
}: {
  projectId: string;
  projectName: string;
  projectDomain: string | null;
  currentSite: string | null;
  onDone: () => void;
  onRelink: () => void;
  linking: boolean;
}) {
  const queryClient = useQueryClient();
  const sitesQuery = useQuery({
    queryKey: ["bingSites", projectId],
    queryFn: () => listBingSites({ data: { projectId } }),
  });
  const sites = sitesQuery.data?.status === "ok" ? sitesQuery.data.data : [];
  const projectHost = projectDomain ? bareHost(projectDomain) : null;
  const matches = (site: Site) => bareHost(site.siteUrl) === projectHost;
  const [pick, setPick] = useState<string | null>(() => currentSite ?? null);
  const [notListed, setNotListed] = useState(false);
  const preselected =
    pick ?? sites.find((site) => site.verified && matches(site))?.siteUrl;
  const selected = sites.find((site) => site.siteUrl === preselected) ?? null;

  const save = useMutation({
    meta: { errorToast: false },
    mutationFn: (siteUrl: string) =>
      setBingSite({ data: { projectId, siteUrl } }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({
        queryKey: bingConnectionOptions(projectId).queryKey,
      });
      void queryClient.invalidateQueries({
        queryKey: ["bingReport", projectId],
      });
      if (result.status === "ok") {
        toast.success("Bing connected");
        onDone();
      }
    },
  });

  if (sitesQuery.isPending) {
    return <Spinner size="sm" label="Loading your Bing sites…" />;
  }
  if (sitesQuery.isError) {
    return (
      <QueryError
        error={sitesQuery.error}
        fallback="Couldn't load your Bing sites."
        onRetry={() => void sitesQuery.refetch()}
        isRetrying={sitesQuery.isFetching}
      />
    );
  }
  if (
    sitesQuery.data.status === "reconnect" ||
    save.data?.status === "reconnect"
  ) {
    return (
      <div className="space-y-3 text-sm">
        <p>Bing needs you to sign in again before it shares your sites.</p>
        <Button size="sm" onClick={onRelink} disabled={linking}>
          {linking ? "Opening Bing…" : "Sign in to Bing again"}
        </Button>
      </div>
    );
  }
  if (notListed || sites.length === 0) {
    return (
      <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4 text-sm">
        <h3 className="font-semibold">
          {projectHost ?? "Your site"} isn't in Bing Webmaster Tools yet
        </h3>
        <p className="text-muted-foreground">
          Bing can copy your site over from Google Search Console in one step.
          In Bing Webmaster Tools, choose Import from Google Search Console and
          sign in with Google. Your site comes over already verified, with its
          sitemaps.
        </p>
        <p className="text-muted-foreground">
          When that's done, come back here and check again. Bing can take a
          couple of days to show your first numbers.
        </p>
        <a
          href="https://www.bing.com/webmasters"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block underline underline-offset-4"
        >
          Open Bing Webmaster Tools ↗
        </a>
        <div className="flex flex-wrap gap-1">
          <Button
            variant="outline"
            size="sm"
            disabled={sitesQuery.isFetching}
            onClick={() => {
              setNotListed(false);
              void sitesQuery.refetch();
            }}
          >
            {sitesQuery.isFetching ? "Checking Bing…" : "Check again"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onRelink}
            disabled={linking}
          >
            Use a different Microsoft account
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm">
        You’re signed in to Bing. Choose the site to use for {projectName}.
      </p>
      <Combobox
        items={sites}
        value={selected}
        itemToStringLabel={(site) => site.siteUrl}
        isItemEqualToValue={(site, value) => site.siteUrl === value.siteUrl}
        autoHighlight
        onValueChange={(site) => {
          if (site) setPick(site.siteUrl);
        }}
      >
        <ComboboxInput
          className="w-full"
          placeholder="Select a site…"
          aria-label="Search your Bing sites"
          disabled={save.isPending}
        />
        <ComboboxContent>
          <ComboboxEmpty>No matching sites.</ComboboxEmpty>
          <ComboboxList>
            {(site: Site) => (
              <ComboboxItem
                key={site.siteUrl}
                value={site}
                disabled={!site.verified}
              >
                <span className="min-w-0">
                  <span className="block break-words">{site.siteUrl}</span>
                  <span className="block text-xs text-muted-foreground">
                    {!site.verified
                      ? "Not verified in Bing yet"
                      : matches(site)
                        ? "Matches this project"
                        : null}
                  </span>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <Button
        variant="link"
        size="sm"
        className="px-0"
        onClick={() => setNotListed(true)}
      >
        My site isn't in this list
      </Button>
      {save.error ? (
        <p role="alert" className="text-sm text-destructive">
          {getStandardErrorMessage(save.error)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          disabled={!selected?.verified || save.isPending}
          onClick={() => selected && save.mutate(selected.siteUrl)}
        >
          {save.isPending ? "Saving…" : "Use this site"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={save.isPending}
          onClick={onDone}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
