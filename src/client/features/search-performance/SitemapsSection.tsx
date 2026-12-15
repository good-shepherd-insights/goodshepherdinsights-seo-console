import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { cn } from "cn";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { Card } from "@/client/components/ui/card";
import { Input } from "@/client/components/ui/input";
import {
  AttestationDialog,
  WillWont,
} from "@/client/features/google-writes/AttestationDialog";
import {
  formatWhen,
  useWriteGrant,
} from "@/client/features/google-writes/useWriteGrant";
import { SitemapsTable } from "@/client/features/search-performance/SitemapsTable";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  checkSitemap,
  getSitemapSubmitState,
  submitSitemap,
} from "@/serverFunctions/googleWrites";
import { PRODUCT_NAME } from "@/shared/branding";
import { GOOGLE_WRITE_ATTESTATIONS, gscPropertyDomain } from "@/shared/gsc";

type Checked =
  | Awaited<ReturnType<typeof checkSitemap>>
  | Awaited<ReturnType<typeof submitSitemap>>;
type Sent = { url: string; sentAt: string; nextAt: string };

/** Where a typed sitemap address starts: the property's own address. */
function propertyBase(siteUrl: string) {
  return siteUrl.startsWith("sc-domain:")
    ? `https://${siteUrl.slice("sc-domain:".length)}/`
    : siteUrl;
}

const CHECK_NAMES = [
  "Opens",
  "Is a valid sitemap",
  "Belongs to this site",
  "Not sent in the last 24 hours",
];

/** Why a check refused to run, in words; null when the checks ran. */
function refusal(result: Checked | null) {
  if (!result || result.status === "checked") return null;
  if (result.status === "needs_permission")
    return "Allow sitemap submits first.";
  if (result.status === "no_access")
    return "Your Google account needs Owner or Full access to this property in Search Console to submit sitemaps.";
  if (result.status === "not_connected") return "Connect Search Console first.";
  if (result.status === "stale_attestation")
    return "This page is out of date. Reload it and try again.";
  if (result.status === "recently_sent")
    return "A sitemap was sent for this property in the last 24 hours.";
  return result.status === "failed" ? result.message : null;
}

function CheckList({
  checks,
  checking,
}: {
  checks: Extract<Checked, { status: "checked" }> | null;
  checking: boolean;
}) {
  const check = { isPending: checking };
  return (
    <ul
      aria-label="Checks"
      aria-live="polite"
      className="border-t border-border"
    >
      {CHECK_NAMES.map((name, index) => {
        const item = checks?.checks[index];
        const why =
          index === 3 && item?.state === "fail" && checks?.lastSubmit
            ? `Sent ${formatWhen(checks.lastSubmit.sentAt)}. You can send again after ${formatWhen(checks.lastSubmit.nextAt)}.`
            : item?.why;
        return (
          <li
            key={name}
            className="flex items-start gap-3 border-b border-border py-2.5"
          >
            <span
              className={cn(
                "mt-px inline-flex size-[22px] shrink-0 items-center justify-center rounded-full text-background",
                item?.state === "pass"
                  ? "bg-success"
                  : item?.state === "fail"
                    ? "bg-destructive"
                    : "border-2 border-border",
              )}
            >
              {item?.state === "pass" ? (
                <Check aria-hidden className="size-3.5" strokeWidth={3} />
              ) : item?.state === "fail" ? (
                <X aria-hidden className="size-3.5" strokeWidth={3} />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block">{name}</span>
              {why ? (
                <span className="block text-sm text-destructive">{why}</span>
              ) : null}
            </span>
            <span
              className={cn(
                "shrink-0 text-sm",
                check.isPending
                  ? "text-info"
                  : item?.state === "pass"
                    ? "text-success"
                    : item?.state === "fail"
                      ? "text-destructive"
                      : "text-muted-foreground",
              )}
            >
              {check.isPending
                ? "Checking…"
                : item?.state === "pass"
                  ? "Passed"
                  : item?.state === "fail"
                    ? "Did not pass"
                    : "Not checked yet"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function SitemapsSection({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const stateKey = ["sitemapSubmitState", projectId];
  const state = useQuery({
    queryKey: stateKey,
    queryFn: () => getSitemapSubmitState({ data: { projectId } }),
  });
  const grant = useWriteGrant(projectId, "sitemap");
  const [panel, setPanel] = useState<"none" | "check" | "result">("none");
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState("");
  const [result, setResult] = useState<Checked | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const check = useMutation({
    mutationFn: (address: string) =>
      checkSitemap({ data: { projectId, url: address } }),
    onSuccess: setResult,
    onError: (error) => setUrlError(getStandardErrorMessage(error)),
  });
  const send = useMutation({
    mutationFn: () =>
      submitSitemap({
        data: {
          projectId,
          url: url.trim(),
          attested: true,
          attestationVersion: GOOGLE_WRITE_ATTESTATIONS.sitemap.version,
        },
      }),
    onSuccess: (outcome) => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: stateKey });
      if (outcome.status === "submitted") {
        setSent({ url: url.trim(), ...outcome });
        setPanel("result");
        setResult(null);
      } else {
        setResult(outcome);
      }
    },
    onError: (error) => {
      setConfirming(false);
      setUrlError(getStandardErrorMessage(error));
    },
  });

  if (state.isPending) return null;
  if (state.isError)
    return (
      <QueryError
        error={state.error}
        fallback="Could not load sitemaps"
        onRetry={() => void state.refetch()}
      />
    );
  const access = state.data;
  if (!access.connected) return null;
  const base = propertyBase(access.siteUrl);
  const domain = gscPropertyDomain(access.siteUrl);
  const canSubmit =
    access.canManage && access.writesAvailable && access.granted;
  const last = sent ?? access.lastSubmit;
  const locked = last !== null && new Date(last.nextAt) > new Date();
  const checks = result?.status === "checked" ? result : null;

  const runCheck = () => {
    const address = url.trim();
    setResult(null);
    if (!/^https?:\/\/[^/]+/.test(address))
      return setUrlError("Enter the full address, starting with https://");
    if (address.replace(/\/+$/, "") === base.replace(/\/+$/, ""))
      return setUrlError(`Add your sitemap’s file name after ${base}`);
    setUrlError("");
    check.mutate(address);
  };

  return (
    <Card
      role="region"
      aria-labelledby="sitemaps-h"
      className="gap-4 p-5 text-[15px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="min-w-0">
          <h2 id="sitemaps-h" className="text-lg font-medium">
            Sitemaps
          </h2>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            A sitemap lists your pages so Google can find them. Property:{" "}
            {domain}
          </p>
        </div>
        {canSubmit && panel === "none" ? (
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
            {locked ? (
              <span className="text-sm text-amber-700 dark:text-warning">
                Sent {formatWhen(last.sentAt)}. Opens again{" "}
                {formatWhen(last.nextAt)}.
              </span>
            ) : null}
            <Button
              disabled={locked}
              onClick={() => {
                setUrl(url || base);
                setResult(null);
                setUrlError("");
                setPanel("check");
              }}
            >
              Submit a sitemap
            </Button>
          </div>
        ) : null}
      </div>

      {access.canManage && access.writesAvailable && !access.granted ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <strong className="font-medium">
            Allow {PRODUCT_NAME} to submit sitemaps
          </strong>
          <p className="max-w-3xl text-foreground/80">
            Right now {PRODUCT_NAME} can only read Search Console. Sending a
            sitemap asks Google to come read your pages, which counts as a
            change, so Google needs your OK first. You can still read your
            sitemap list below without it.
          </p>
          <WillWont
            will={[
              "Send a sitemap only after you click Submit and confirm",
              "Send at most once every 24 hours",
              "Keep reading your searches and clicks like today",
            ]}
            wont={[
              "Remove sitemaps or change Search Console settings",
              "Add or remove people who can see your site",
              "Touch any other site in your Google account",
            ]}
          />
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
            <Button pending={grant.isPending} onClick={() => grant.mutate()}>
              {grant.isPending ? "Opening Google…" : "Allow sitemap submits"}
            </Button>
            <span className="text-sm text-muted-foreground">
              Google opens a permission screen. You can take this back anytime
              in Project settings.
            </span>
          </div>
        </div>
      ) : null}

      {panel === "check" ? (
        <div className="flex flex-col gap-3.5 rounded-lg border border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <h3 className="font-medium">Submit a sitemap</h3>
            <span className="text-sm text-muted-foreground">
              Step 1 of 2: check it
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5 text-sm text-foreground/80">
              Sitemap address
              <Input
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={url}
                aria-describedby="sitemap-help"
                onChange={(event) => {
                  setUrl(event.target.value);
                  setResult(null);
                  setUrlError("");
                }}
              />
            </label>
            <Button
              variant="outline"
              pending={check.isPending}
              onClick={runCheck}
            >
              {check.isPending ? "Checking…" : "Check"}
            </Button>
          </div>
          <p id="sitemap-help" className="text-sm text-muted-foreground">
            Finish the address with your sitemap’s file name. Many sites use
            sitemap.xml or sitemap_index.xml. Checking is free and sends nothing
            to Google.
          </p>
          {urlError || refusal(result) ? (
            <p role="alert" className="text-sm text-destructive">
              {urlError || refusal(result)}
            </p>
          ) : null}
          <CheckList checks={checks} checking={check.isPending} />
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
            <Button
              disabled={!checks?.ready || check.isPending}
              onClick={() => setConfirming(true)}
            >
              Submit to Google
            </Button>
            <Button variant="ghost" onClick={() => setPanel("none")}>
              Cancel
            </Button>
            <span className="text-sm text-muted-foreground">
              {checks?.ready
                ? "All checks passed. You’ll confirm before anything is sent."
                : "Check the address first."}
            </span>
          </div>
        </div>
      ) : null}

      {panel === "result" && sent ? (
        <div
          role="status"
          className="flex flex-col gap-2.5 rounded-lg border border-success/60 p-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-full bg-success text-background">
              <Check aria-hidden className="size-3.5" strokeWidth={3} />
            </span>
            <strong className="font-medium">
              Sent to Google at {formatWhen(sent.sentAt)}
            </strong>
          </div>
          <p className="wrap-anywhere text-foreground/80">{sent.url}</p>
          <p className="max-w-3xl text-foreground/80">
            Google will read it on its own schedule, often within a few days.
            Its status shows in the list below after your next read.
          </p>
          <p className="text-sm text-muted-foreground">
            Next submit allowed after {formatWhen(sent.nextAt)} (24 hours).
          </p>
          <div>
            <Button variant="outline" onClick={() => setPanel("none")}>
              Done
            </Button>
          </div>
        </div>
      ) : null}

      <SitemapsTable projectId={projectId} sent={sent} />

      {confirming ? (
        <AttestationDialog
          title="Send this sitemap to Google?"
          warning={`Only send sitemaps for sites you own or manage, listing only that site's pages. Sending sitemaps you don't have the right to submit breaks Google's rules and can get your account removed from ${PRODUCT_NAME}.`}
          attestation={GOOGLE_WRITE_ATTESTATIONS.sitemap.text.replace(
            "{site}",
            domain,
          )}
          pending={send.isPending}
          onSend={() => send.mutate()}
          onClose={() => setConfirming(false)}
        >
          <p className="font-medium wrap-anywhere">{url.trim()}</p>
          <p className="text-foreground/80">
            Google is asked to read it for {domain}. Nothing else in Search
            Console changes.
          </p>
          <p className="text-muted-foreground">
            After sending, the next submit opens in 24 hours.
          </p>
        </AttestationDialog>
      ) : null}
    </Card>
  );
}
