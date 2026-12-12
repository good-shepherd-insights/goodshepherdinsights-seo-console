import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryError } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import {
  SuggestionChips,
  useSiteSuggestions,
} from "@/client/features/projects/contextSuggestions";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import { dashboardSetupKey } from "@/client/design/get-started/useSetupProgress";
import { renderingCreditsNeededText } from "@/shared/audit-rendering";
import { AuditStatus } from "@/shared/audit-status";
import { defaultScopeForInput } from "@/shared/researchScope";
import { startAudit } from "@/serverFunctions/audit";
import { getBacklinksOverview } from "@/serverFunctions/backlinks";
import { getDashboardOverview } from "@/serverFunctions/dashboard";
import { getDomainOverview } from "@/serverFunctions/domain";

type StepProps = { projectId: string; domain: string | null };

// The first-audit service's defaults.
const FIRST_AUDIT_PAGES = 50;

const fieldClass = "flex min-w-0 flex-[1_1_220px] flex-col gap-1.5";
const fieldLabel = "text-sm text-muted-foreground";
const row = "flex flex-wrap items-center gap-x-4 gap-y-2 text-sm";

function NoWebsite() {
  return (
    <span className="text-sm text-muted-foreground">
      Add your website first
    </span>
  );
}

export function InlineAuditStep({ projectId, domain }: StepProps) {
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["dashboardOverview", projectId],
    queryFn: () => getDashboardOverview({ data: { projectId } }),
    // Keep a running scan's page count live on this page.
    refetchInterval: (query) =>
      query.state.data?.audit?.status === AuditStatus.Running ? 5000 : false,
  });
  const audit = overview.data?.audit ?? null;
  const running = audit?.status === AuditStatus.Running;
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running)
      void queryClient.invalidateQueries({
        queryKey: dashboardSetupKey(projectId),
      });
    wasRunning.current = running;
  }, [running, projectId, queryClient]);

  const start = useMutation({
    meta: { errorToast: false },
    mutationFn: () =>
      startAudit({
        data: {
          projectId,
          startUrl: `https://${domain}`,
          maxPages: FIRST_AUDIT_PAGES,
          lighthouseStrategy: "none",
          // Rendering reserves credits; Get started scans for free, like the first audit on installs without a renderer.
          renderJavaScript: false,
        },
      }),
    onSuccess: () =>
      Promise.all(
        [
          ["dashboardOverview", projectId],
          dashboardSetupKey(projectId),
          ["audit-history", projectId],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });

  if (!domain) return <NoWebsite />;
  const status = audit
    ? running
      ? { tone: "text-muted-foreground", text: "Scan running" }
      : audit.status === AuditStatus.Completed
        ? { tone: "text-success", text: "Scan finished" }
        : { tone: "text-destructive", text: "Scan didn’t finish" }
    : null;
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <div className={fieldClass}>
          <span className={fieldLabel}>Website</span>
          <span className="rounded-lg border bg-background px-3.5 py-2.5">
            https://{domain}
          </span>
        </div>
      </div>
      {audit && status ? (
        <div role="status" className={row}>
          <span className={status.tone}>{status.text}</span>
          <span className="text-muted-foreground tabular-nums">
            {running
              ? `${audit.pagesCrawled} of up to ${audit.pagesTotal} pages crawled`
              : `${audit.pagesCrawled} pages checked`}{" "}
            ·{" "}
            {parseDbTimestamp(audit.startedAt).toLocaleDateString(undefined, {
              dateStyle: "medium",
            })}
          </span>
        </div>
      ) : null}
      <div className={row}>
        <Button
          onClick={() => start.mutate()}
          pending={start.isPending}
          disabled={running}
        >
          {audit ? "Scan again" : "Scan my site"}
        </Button>
      </div>
      {start.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorCode(start.error) === "INSUFFICIENT_CREDITS"
            ? renderingCreditsNeededText(FIRST_AUDIT_PAGES)
            : getStandardErrorMessage(start.error, "Failed to start audit")}
        </p>
      ) : null}
    </>
  );
}

/** Runs a tool's own server function, which bills and saves the result. */
function LookupStep({
  projectId,
  domain,
  run,
  label,
  suggestions = [],
}: StepProps & {
  run: (domain: string) => Promise<unknown>;
  label: string;
  /** Other domains to pick; the button runs the picked one. */
  suggestions?: string[];
}) {
  const queryClient = useQueryClient();
  const lookup = useMutation({
    meta: { errorToast: false },
    mutationFn: run,
    onSuccess: () =>
      Promise.all(
        [dashboardSetupKey(projectId), ["dashboardToolRuns", projectId]].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const [picked, setPicked] = useState<string | null>(null);
  if (!domain) return <NoWebsite />;
  const target = picked ?? domain;
  return (
    <>
      <div className={row}>
        <Button
          onClick={() => lookup.mutate(target)}
          pending={lookup.isPending}
        >
          {label} {target}
        </Button>
      </div>
      <SuggestionChips
        items={[domain, ...suggestions].filter((site) => site !== target)}
        disabled={lookup.isPending}
        onPick={setPicked}
      />
      {lookup.isError ? (
        <QueryError
          variant="inline"
          error={lookup.error}
          fallback="Lookup failed."
        />
      ) : null}
    </>
  );
}

export function InlineBacklinksStep({ projectId, domain }: StepProps) {
  return (
    <LookupStep
      projectId={projectId}
      domain={domain}
      label="Look up backlinks for"
      run={(target) =>
        getBacklinksOverview({
          data: { projectId, target, scope: defaultScopeForInput(target) },
        })
      }
    />
  );
}

export function InlineDomainStep({ projectId, domain }: StepProps) {
  const { competitors } = useSiteSuggestions(projectId);
  return (
    <LookupStep
      projectId={projectId}
      domain={domain}
      label="Look up"
      suggestions={competitors}
      run={(target) =>
        getDomainOverview({
          data: {
            projectId,
            domain: target,
            scope: defaultScopeForInput(target),
          },
        })
      }
    />
  );
}
