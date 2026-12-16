import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { QueryState } from "@/client/components/QueryState";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/client/components/ui/alert-dialog";
import { Button } from "@/client/components/ui/button";
import {
  AttestationDialog,
  WillWont,
} from "@/client/features/google-writes/AttestationDialog";
import {
  formatWhen,
  useWriteGrant,
} from "@/client/features/google-writes/useWriteGrant";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  checkIndexingSubmit,
  getIndexingPageState,
  publishIndexingUrl,
} from "@/serverFunctions/googleWrites";
import { PRODUCT_NAME } from "@/shared/branding";
import { GOOGLE_WRITE_ATTESTATIONS } from "@/shared/gsc";
import { Facts, Section } from "./parts";

const NOT_OFFERED = "Not offered: no job posting or live video on this page";

type Outcome =
  | Awaited<ReturnType<typeof checkIndexingSubmit>>
  | Awaited<ReturnType<typeof publishIndexingUrl>>;

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * Indexing API "Submit to Google" for one audited page. Offered only when the
 * page's JSON-LD has a job posting or a livestream, read from the page now.
 */
export function SubmitToGoogle({
  projectId,
  url,
  hasStructuredData,
}: {
  projectId: string;
  url: string;
  hasStructuredData: boolean;
}) {
  if (!hasStructuredData)
    return (
      <Section title="Submit to Google">
        <Facts rows={[["Submit to Google", NOT_OFFERED, "muted"]]} />
      </Section>
    );
  return <Eligibility projectId={projectId} url={url} />;
}

function Eligibility({ projectId, url }: { projectId: string; url: string }) {
  const query = useQuery({
    queryKey: ["indexingPageState", projectId, url],
    queryFn: () => getIndexingPageState({ data: { projectId, url } }),
  });
  return (
    <QueryState query={query} errorFallback="Could not check this page">
      {(state) =>
        state.status === "eligible" ? (
          <Eligible projectId={projectId} url={url} state={state} />
        ) : (
          <Section title="Submit to Google">
            <Facts
              rows={[
                [
                  "Submit to Google",
                  state.status === "not_connected"
                    ? "Not offered: Search Console isn’t connected to this project"
                    : state.status === "not_on_property"
                      ? `Not offered: this page isn’t on ${state.siteUrl}`
                      : state.status === "unreadable"
                        ? `Couldn’t check: ${state.problem}`
                        : NOT_OFFERED,
                  "muted",
                ],
              ]}
            />
          </Section>
        )
      }
    </QueryState>
  );
}

type EligibleState = Extract<
  Awaited<ReturnType<typeof getIndexingPageState>>,
  { status: "eligible" }
>;

function Eligible({
  projectId,
  url,
  state,
}: {
  projectId: string;
  url: string;
  state: EligibleState;
}) {
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [dialog, setDialog] = useState<"none" | "permission" | "confirm">(
    "none",
  );
  const grant = useWriteGrant(projectId, "indexing");
  const preflight = useMutation({
    mutationFn: () => checkIndexingSubmit({ data: { projectId, url } }),
    onSuccess: (result) => {
      setOutcome(result);
      if (result.status === "needs_permission") setDialog("permission");
      if (result.status === "ready") setDialog("confirm");
    },
  });
  const publish = useMutation({
    mutationFn: () =>
      publishIndexingUrl({
        data: {
          projectId,
          url,
          attested: true,
          attestationVersion: GOOGLE_WRITE_ATTESTATIONS.indexing.version,
        },
      }),
    onSuccess: (result) => {
      setDialog("none");
      setOutcome(result);
      void queryClient.invalidateQueries({
        queryKey: ["indexingPageState", projectId, url],
      });
    },
    onError: () => setDialog("none"),
  });
  const what = state.markup === "JobPosting" ? "job posting" : "live video";
  const removed = outcome?.status === "markup_removed";
  const sent = outcome?.status === "sent" ? outcome : null;
  const last =
    sent ??
    (outcome?.status === "recently_sent" ? outcome : null) ??
    state.lastSent;
  const locked = last !== null && new Date(last.nextAt) > new Date();
  const error =
    (preflight.error ?? publish.error)
      ? getStandardErrorMessage(preflight.error ?? publish.error)
      : outcome?.status === "failed"
        ? outcome.message
        : outcome?.status === "unreadable"
          ? `Couldn’t read the page: ${outcome.problem}`
          : outcome?.status === "stale_attestation"
            ? "This page is out of date. Reload it and try again."
            : null;

  return (
    <Section title="Submit to Google">
      {state.canManage && !removed ? (
        <div className="flex flex-col items-start gap-2">
          <Button
            disabled={locked}
            pending={preflight.isPending}
            onClick={() => preflight.mutate()}
          >
            <Send data-icon="inline-start" />
            {locked ? "Sent today" : "Submit to Google"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Only for job and livestream pages. Google may ignore or penalize
            other uses.
          </p>
        </div>
      ) : null}
      {outcome?.status === "not_owner" ? (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-lg border border-destructive/60 p-3.5"
        >
          <div className="font-medium">
            Your Google account isn&apos;t an owner of this site in Search
            Console
          </div>
          <p className="text-foreground/80">
            Google only takes these updates from a site owner. Ask whoever
            manages your Search Console to make you an owner, or connect with
            the Google account that already is one. Nothing was sent.
          </p>
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <a
                  href="https://search.google.com/search-console/users"
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              Open Search Console users ↗
            </Button>
            <Button variant="outline" onClick={() => preflight.mutate()}>
              Check again
            </Button>
          </div>
        </div>
      ) : null}
      {sent ? (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-lg border border-success/60 p-3.5"
        >
          <div className="font-medium">Google received the update</div>
          <p className="text-foreground/80">
            Sent today at {timeOf(sent.sentAt)}. Google decides when to visit
            the page again.
            {sent.googleReceivedAt
              ? ` Google’s record shows it at ${formatWhen(sent.googleReceivedAt)}.`
              : ""}
          </p>
        </div>
      ) : null}
      {locked && last ? (
        <p role="status" className="text-sm text-foreground/80">
          {sent ? "" : `Already sent at ${formatWhen(last.sentAt)}. `}You can
          send again at {formatWhen(last.nextAt)}.
        </p>
      ) : null}
      {removed ? (
        <div
          role="status"
          className="flex flex-col gap-1 rounded-lg border border-border p-3.5"
        >
          <div className="font-medium">
            Submit to Google is off for this page
          </div>
          <p className="text-foreground/80">
            We checked again and the {what} is no longer on the page. If you add
            it back, the next audit will find it and the button returns.
          </p>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Facts
        rows={[
          [
            "Structured data",
            removed
              ? "No job posting or livestream found, checked just now"
              : `${what === "job posting" ? "Job posting" : "Live video"} found on this page, checked just now`,
            removed ? "muted" : "good",
          ],
          [
            "Last sent",
            last ? formatWhen(last.sentAt) : "Not sent yet",
            last ? "ok" : "muted",
          ],
        ]}
      />
      {dialog === "permission" ? (
        <PermissionDialog
          pending={grant.isPending}
          onAllow={() => grant.mutate()}
          onClose={() => setDialog("none")}
        />
      ) : null}
      {dialog === "confirm" ? (
        <AttestationDialog
          title="Submit this page to Google?"
          warning={`Google only allows this for real job postings and livestreams. Sending other pages, or pages you don't have the right to manage, breaks Google's rules and can get your account removed from ${PRODUCT_NAME}.`}
          attestation={GOOGLE_WRITE_ATTESTATIONS.indexing.text}
          pending={publish.isPending}
          onSend={() => publish.mutate()}
          onClose={() => setDialog("none")}
        >
          <p className="text-foreground/80">
            {PRODUCT_NAME} tells Google this {what} page changed, so Google can
            visit it sooner and update its listing.
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-foreground/80">
            <li>Sent for this one page only.</li>
            <li>You can send it once a day.</li>
            <li>
              We check the {what} is still on the page right before sending.
            </li>
          </ul>
        </AttestationDialog>
      ) : null}
    </Section>
  );
}

function PermissionDialog({
  pending,
  onAllow,
  onClose,
}: {
  pending: boolean;
  onAllow: () => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <AlertDialogContent className="data-[size=default]:sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            Allow {PRODUCT_NAME} to submit job and livestream pages
          </AlertDialogTitle>
        </AlertDialogHeader>
        <p className="text-sm text-foreground/80">
          Right now {PRODUCT_NAME} can only read Search Console. Telling Google
          that a page changed needs one more permission from your Google
          account. Google asks for it once.
        </p>
        <WillWont
          will={[
            "Send a page only after you click Submit and confirm",
            "Only send pages it checked for a job posting or livestream",
            "Send each page at most once a day",
          ]}
          wont={[
            "Send any other kind of page",
            "Change your website or Search Console settings",
            "Send anything on its own",
          ]}
        />
        <p className="text-sm text-muted-foreground">
          Google only accepts this from someone listed as an owner of the site
          in Search Console. You can take the permission back anytime in Project
          settings.
        </p>
        <AlertDialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Not now
          </Button>
          <Button pending={pending} onClick={onAllow}>
            Continue to Google
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
