import { formatRelativeTime } from "@/client/lib/relative-time";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import { Switch } from "@/client/components/ui/switch";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { captureClientEvent } from "@/client/lib/posthog";
import {
  deleteReport,
  getReport,
  shareReport,
  unshareReport,
  type ReportListItem,
} from "@/serverFunctions/reports";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";
import { formatRunDay } from "@/client/features/dashboard/cardParts";
import { localDate } from "@/client/features/settings/CreateApiKeyDialog";
import { isShareLive, sharePath } from "@/shared/report-share";
import type { ReportMetadata } from "@/types/schemas/reports";

// Query keys for the reports and templates pages. staleTime is 0 wherever these are used:
// the pages exist to inspect what an agent just wrote, so the app-wide
// five-minute staleTime would show a pre-save list as current.
export const reportsQueryKey = (projectId: string) =>
  ["reports", projectId] as const;

export const reportQueryKey = (projectId: string, reportId: string) =>
  ["report", projectId, reportId] as const;

export const reportTemplatesQueryKey = (projectId: string) =>
  ["report-templates", projectId] as const;

/**
 * "Ben · Claude Code". The person is the half that means something (it comes
 * from the session); the client half is a self-reported hint, so it stands
 * alone when the user cannot be resolved.
 */
export function formatCreatedBy(report: ReportListItem): string {
  return report.createdByName
    ? `${report.createdByName} · ${report.createdBy}`
    : report.createdBy;
}

/**
 * One delete flow for both the list row and the detail page, so the toast, the
 * event and the invalidation cannot drift apart.
 */
export function useDeleteReport(projectId: string, onDeleted?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) =>
      deleteReport({ data: { projectId, reportId } }),
    onSuccess: (_result, reportId) => {
      captureClientEvent("report:deleted", {
        project_id: projectId,
        report_id: reportId,
      });
      toast.success("Report deleted");
      void queryClient.invalidateQueries({
        queryKey: reportsQueryKey(projectId),
      });
      // Drop the detail entry too, or a later visit to that URL renders the
      // deleted report from cache before the refetch turns it into a 404.
      queryClient.removeQueries({
        queryKey: reportQueryKey(projectId, reportId),
      });
      onDeleted?.();
    },
  });
}

/** Reports have no version history and no undo, so deletes are confirmed by name. */
export function DeleteReportModal({
  title,
  isPending,
  onClose,
  onConfirm,
}: {
  title: string;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      title={`Delete \u201c${title}\u201d?`}
      confirmLabel="Delete report"
      destructive
      pending={isPending}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      This cannot be undone.
    </ConfirmDialog>
  );
}

/** The end of a local day, as the ISO time the server stores. */
const endOfDay = (day: string) => new Date(`${day}T23:59:59`).toISOString();

const EXPIRY_CHOICES: { value: ExpiryChoice; label: string; days?: number }[] =
  [
    { value: "never", label: "Never" },
    { value: "7", label: "7 days", days: 7 },
    { value: "30", label: "30 days", days: 30 },
    { value: "date", label: "Date" },
  ];
type ExpiryChoice = "never" | "7" | "30" | "date";

/**
 * The share toggle and the link's end. The link is built from the browser's
 * own origin, so the same report shares correctly from the hosted app and from
 * a self-hosted hostname without the server knowing either. Turning the toggle
 * off ends the link at once; an end date ends it on that day.
 */
export function ShareReportModal({
  report,
  onClose,
}: {
  report: Pick<
    ReportListItem,
    "id" | "projectId" | "title" | "shareToken" | "sharedAt" | "shareExpiresAt"
  >;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const switchId = useId();
  const { projectId, id: reportId } = report;
  // Share, unshare and moving the end in one mutation, keyed by the state it
  // moves to. The response is written straight into the report query so the
  // modal shows the new link without waiting for a refetch; the list is
  // invalidated because its rows carry the same metadata.
  const mutation = useMutation({
    meta: { errorToast: false },
    mutationFn: (next: { shared: boolean; expiresAt?: string | null }) =>
      next.shared
        ? shareReport({
            data: { projectId, reportId, expiresAt: next.expiresAt },
          })
        : unshareReport({ data: { projectId, reportId } }),
    onSuccess: (result) => {
      // No client event here: the service already captures report:shared and
      // report:unshared server-side, and a second one would double the count.
      queryClient.setQueryData(
        reportQueryKey(projectId, reportId),
        (previous: ReportListItem | undefined) =>
          previous ? { ...previous, ...result } : previous,
      );
      void queryClient.invalidateQueries({
        queryKey: reportsQueryKey(projectId),
      });
    },
  });
  // The toggle follows the click while the mutation is in flight — a round
  // trip that leaves the switch sitting in its old position reads as broken.
  const shared = isShareLive(report);
  const ended =
    !shared && report.shareToken !== null && report.shareExpiresAt !== null;
  const url = shared
    ? `${window.location.origin}${sharePath(report.shareToken ?? "")}`
    : "";
  const [choice, setChoice] = useState<ExpiryChoice>(
    report.shareExpiresAt ? "date" : "never",
  );
  const endDay = report.shareExpiresAt
    ? new Date(report.shareExpiresAt).toLocaleDateString("en-CA")
    : "";
  const pickChoice = (next: ExpiryChoice) => {
    setChoice(next);
    const days = EXPIRY_CHOICES.find((item) => item.value === next)?.days;
    if (next === "never") mutation.mutate({ shared: true, expiresAt: null });
    if (days) {
      mutation.mutate({ shared: true, expiresAt: endOfDay(localDate(days)) });
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Clipboard not available");
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle>Share</DialogTitle>
          <DialogDescription className="truncate">
            {report.title}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border">
          <Field orientation="horizontal" className="p-4">
            <FieldContent>
              <FieldLabel htmlFor={switchId}>Public link</FieldLabel>
              <FieldDescription id={`${switchId}-description`}>
                {shared
                  ? `Anyone with the link can view${report.shareExpiresAt ? ` until ${formatRunDay(report.shareExpiresAt)}` : ""}. No sign-in needed.`
                  : ended
                    ? `The link ended ${formatRunDay(report.shareExpiresAt ?? "")}. Turn this on for a new link.`
                    : "Only members of your organization can open it. A link that was open can keep loading for up to a minute."}
              </FieldDescription>
            </FieldContent>
            <Switch
              id={switchId}
              aria-describedby={`${switchId}-description`}
              checked={mutation.isPending ? mutation.variables.shared : shared}
              disabled={mutation.isPending}
              onCheckedChange={(checked) => {
                // A new link has no end until one is picked.
                setChoice("never");
                mutation.mutate({ shared: checked });
              }}
            />
          </Field>

          {shared ? (
            <div className="space-y-3 border-t border-border p-4">
              {/* The field wraps onto its own line when the row gets narrow, so
                  the link stays readable on a phone instead of shrinking. */}
              <div className="flex flex-wrap items-stretch gap-2">
                <Input
                  readOnly
                  value={url}
                  aria-label="Share link"
                  onFocus={(event) => event.target.select()}
                  className="min-w-0 flex-1 basis-64"
                />
                <div className="ml-auto flex items-stretch gap-2">
                  <Button
                    variant="outline"
                    size="icon"
                    nativeButton={false}
                    aria-label="Open link"
                    title="Open"
                    render={<a href={url} target="_blank" rel="noreferrer" />}
                  >
                    <ExternalLink />
                  </Button>
                  <Button onClick={() => void copy()}>
                    <Copy data-icon="inline-start" />
                    Copy link
                  </Button>
                </div>
              </div>
              <Field>
                <FieldLabel>Link ends</FieldLabel>
                <div className="flex flex-wrap items-center gap-2">
                  <SegmentedToggle
                    showLabels
                    disabled={mutation.isPending}
                    value={choice}
                    onChange={pickChoice}
                    items={EXPIRY_CHOICES.map(({ value, label }) => ({
                      value,
                      label,
                      icon: null,
                    }))}
                  />
                  {choice === "date" ? (
                    <Input
                      type="date"
                      aria-label="End date"
                      className="w-auto"
                      min={localDate(1)}
                      defaultValue={endDay}
                      disabled={mutation.isPending}
                      onChange={(event) => {
                        const day = event.target.value;
                        if (day >= localDate(1)) {
                          mutation.mutate({
                            shared: true,
                            expiresAt: endOfDay(day),
                          });
                        }
                      }}
                    />
                  ) : null}
                </div>
              </Field>
              <p className="text-xs text-muted-foreground">
                Shows the latest saved version. Hidden from search engines.
                {report.sharedAt
                  ? ` Link created ${formatRelativeTime(report.sharedAt)}.`
                  : ""}
              </p>
            </div>
          ) : null}
        </div>

        {/* Shown in place rather than as a toast: the message belongs next to
            the toggle that would not move. */}
        {mutation.isError ? (
          <p className="text-sm text-destructive">
            {getStandardErrorMessage(
              mutation.error,
              "Failed to update sharing",
            )}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Share for the app's Letter documents (the Action plan, the Site audit
 * report): `prepare` writes the document's report, then the Share dialog
 * opens on it. Render `dialog` once on the page.
 */
export function useDocumentShare(
  projectId: string,
  prepare: () => Promise<ReportMetadata>,
) {
  const queryClient = useQueryClient();
  const [reportId, setReportId] = useState<string | null>(null);
  const report = useQuery({
    queryKey: reportQueryKey(projectId, reportId ?? ""),
    queryFn: () => getReport({ data: { projectId, reportId: reportId ?? "" } }),
    enabled: reportId !== null,
  });
  const open = useMutation({
    mutationFn: prepare,
    onSuccess: (saved) => {
      queryClient.setQueryData(reportQueryKey(projectId, saved.id), {
        ...saved,
        createdByName: null,
        templateName: null,
      });
      setReportId(saved.id);
    },
  });
  return {
    open: () => open.mutate(),
    pending: open.isPending,
    dialog:
      reportId && report.data ? (
        <ShareReportModal
          report={report.data}
          onClose={() => setReportId(null)}
        />
      ) : null,
  };
}
