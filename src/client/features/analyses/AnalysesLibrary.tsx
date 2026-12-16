import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Circle } from "lucide-react";
import { toast } from "sonner";
import { BackLink, PageHeader } from "@/client/components/PageHeader";
import { QueryState } from "@/client/components/QueryState";
import { Button } from "@/client/components/ui/button";
import { dashboardAnalysesQueryKey } from "@/client/features/analyses/DashboardAnalyses";
import { gscPropertyLabel } from "@/client/features/dashboard/cardParts";
import { reportTemplatesQueryKey } from "@/client/features/reports/shared";
import {
  addDashboardAnalysis,
  listDashboardAnalyses,
  removeDashboardAnalysis,
} from "@/serverFunctions/analyses";
import { getDashboardActivation } from "@/serverFunctions/dashboard";
import {
  deleteReportTemplate,
  saveReportTemplate,
} from "@/serverFunctions/reportTemplates";
import { PRODUCT_NAME } from "@/shared/branding";
import {
  ANALYSES,
  ANALYSIS_CATEGORIES,
  analysisBlockType,
  analysisIdSchema,
  type AnalysisId,
} from "@/shared/analyses";

type Filter = "All" | (typeof ANALYSIS_CATEGORIES)[number];
type Need = "gsc" | "ga4";
// What the last add did, for its status line and Undo.
type Added = { where: "report"; templateId: string } | { where: "dashboard" };

const NEED_LABELS: Record<Need, string> = {
  gsc: "Search Console",
  ga4: "Google Analytics",
};
const NEED_HASH: Record<Need, string> = {
  gsc: "search-console",
  ga4: "google-analytics",
};
const IDS = analysisIdSchema.options;

export function AnalysesLibrary({ projectId }: { projectId: string }) {
  const activationQuery = useQuery({
    queryKey: ["dashboardActivation", projectId],
    queryFn: () => getDashboardActivation({ data: { projectId } }),
  });
  const cardsQuery = useQuery({
    queryKey: dashboardAnalysesQueryKey(projectId),
    queryFn: () => listDashboardAnalyses({ data: { projectId } }),
  });
  const [filter, setFilter] = useState<Filter>("All");
  const shown = IDS.filter(
    (id) => filter === "All" || ANALYSES[id].category === filter,
  );

  return (
    <div className="overflow-auto px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          backLink={
            <BackLink to="/p/$projectId/reports" params={{ projectId }}>
              Reports
            </BackLink>
          }
          title="Ready-made analyses"
          description={`Add one to a report or to your dashboard. Each one reads the Search Console and Google Analytics history saved in ${PRODUCT_NAME} only when you press Read now, and reading is free.`}
        />

        <QueryState
          query={activationQuery}
          errorFallback="Failed to load your connected data"
        >
          {(activation) => {
            const connected: Record<Need, string | null> = {
              gsc: activation.gsc.connected
                ? gscPropertyLabel(activation.gsc.siteUrl ?? "")
                : null,
              ga4: activation.ga4.connected
                ? (activation.ga4.propertyDisplayName ?? "")
                : null,
            };
            return (
              <>
                <section
                  aria-label="Connected data"
                  className="flex flex-wrap items-center gap-x-7 gap-y-1 rounded-xl bg-card px-5 py-3 text-sm"
                >
                  {(["gsc", "ga4"] as const).map((need) => (
                    <span
                      key={need}
                      className="inline-flex min-h-11 min-w-0 items-center gap-2 break-all"
                    >
                      <NeedMark ok={connected[need] !== null} />
                      <span>
                        {NEED_LABELS[need]}{" "}
                        <span className="text-muted-foreground">
                          · {connected[need] ?? "not connected"}
                        </span>
                      </span>
                      {connected[need] === null ? (
                        <ConnectLink projectId={projectId} need={need} />
                      ) : null}
                    </span>
                  ))}
                </section>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <div
                    role="group"
                    aria-label="Show analyses about"
                    className="flex flex-wrap gap-2"
                  >
                    {(["All", ...ANALYSIS_CATEGORIES] as const).map((name) => (
                      <Button
                        key={name}
                        variant={filter === name ? "secondary" : "outline"}
                        aria-pressed={filter === name}
                        onClick={() => setFilter(name)}
                      >
                        {name}
                      </Button>
                    ))}
                  </div>
                  <p
                    aria-live="polite"
                    className="text-sm text-muted-foreground"
                  >
                    {shown.length === IDS.length
                      ? `${IDS.length} analyses`
                      : `Showing ${shown.length} of ${IDS.length}`}
                  </p>
                </div>

                <section
                  aria-label="Analyses"
                  className="grid gap-x-10 rounded-xl bg-card px-5 pb-2 md:grid-cols-2"
                >
                  {shown.map((id) => (
                    <AnalysisItem
                      key={id}
                      projectId={projectId}
                      id={id}
                      connected={connected}
                      onDashboard={cardsQuery.data?.includes(id) ?? false}
                    />
                  ))}
                </section>
              </>
            );
          }}
        </QueryState>
      </div>
    </div>
  );
}

function NeedMark({ ok }: { ok: boolean }) {
  return ok ? (
    <Check aria-hidden className="size-3.5 shrink-0 text-success" />
  ) : (
    <Circle aria-hidden className="size-3.5 shrink-0 text-warning" />
  );
}

function ConnectLink({ projectId, need }: { projectId: string; need: Need }) {
  return (
    <Link
      to="/p/$projectId/settings/integrations"
      params={{ projectId }}
      hash={NEED_HASH[need]}
      className="inline-flex min-h-11 items-center px-1 underline-offset-4 hover:underline"
    >
      Connect {NEED_LABELS[need]}
    </Link>
  );
}

function AnalysisItem({
  projectId,
  id,
  connected,
  onDashboard,
}: {
  projectId: string;
  id: AnalysisId;
  connected: Record<Need, string | null>;
  onDashboard: boolean;
}) {
  const def = ANALYSES[id];
  const queryClient = useQueryClient();
  const [added, setAdded] = useState<Added | null>(null);
  const missing = def.needs.filter((need) => connected[need] === null);
  const refreshCards = () =>
    queryClient.invalidateQueries({
      queryKey: dashboardAnalysesQueryKey(projectId),
    });

  const addToReport = useMutation({
    mutationFn: () =>
      saveReportTemplate({
        data: {
          projectId,
          name: def.name,
          description: def.answers,
          blocks: [{ id: "b1", type: analysisBlockType(id) }],
        },
      }),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: reportTemplatesQueryKey(projectId),
      });
      setAdded({ where: "report", templateId: result.templateId });
    },
  });
  const addToDashboard = useMutation({
    mutationFn: () =>
      addDashboardAnalysis({ data: { projectId, analysisId: id } }),
    onSuccess: async () => {
      await refreshCards();
      setAdded({ where: "dashboard" });
    },
  });
  const undo = useMutation({
    mutationFn: async (last: Added) => {
      if (last.where === "report")
        await deleteReportTemplate({
          data: { projectId, templateId: last.templateId },
        });
      else
        await removeDashboardAnalysis({ data: { projectId, analysisId: id } });
    },
    onSuccess: async (_result, last) => {
      if (last.where === "dashboard") await refreshCards();
      else
        void queryClient.invalidateQueries({
          queryKey: reportTemplatesQueryKey(projectId),
        });
      setAdded(null);
    },
  });
  const inReport = added?.where === "report";

  return (
    <article className="flex min-w-0 flex-col gap-2 border-b py-5">
      <div>
        <h2 className="text-base font-medium">{def.name}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{def.answers}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
        <span className="text-muted-foreground">Needs</span>
        {def.needs.map((need) => (
          <span
            key={need}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-px ${connected[need] === null ? "border-warning text-warning" : "text-muted-foreground"}`}
          >
            <NeedMark ok={connected[need] !== null} />
            {NEED_LABELS[need]}
            <span className="sr-only">
              {connected[need] === null ? ", not connected" : ", connected"}
            </span>
          </span>
        ))}
      </div>

      {missing.length ? (
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <ConnectLink projectId={projectId} need={missing[0]} />
          <span className="text-xs text-muted-foreground">
            You can add it once {NEED_LABELS[missing[0]]} is connected.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={inReport || addToReport.isPending}
            onClick={() => addToReport.mutate()}
          >
            {inReport ? "In report" : "Add to report"}
          </Button>
          <Button
            variant="outline"
            disabled={onDashboard || addToDashboard.isPending}
            onClick={() => addToDashboard.mutate()}
          >
            {onDashboard ? "On dashboard" : "Add to dashboard"}
          </Button>
        </div>
      )}

      {added ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border bg-muted/40 py-1 pr-1 pl-3 text-sm"
        >
          <Check aria-hidden className="size-3.5 shrink-0 text-success" />
          <span className="min-w-0 flex-[1_1_12rem]">
            {added.where === "dashboard"
              ? "Added to your dashboard. It shows Not read yet until you press Read now."
              : "Added to a new report template. Its block fills from your saved history when you make a report."}
          </span>
          {added.where === "dashboard" ? (
            <Button
              variant="link"
              nativeButton={false}
              render={<Link to="/p/$projectId" params={{ projectId }} />}
            >
              Open dashboard
            </Button>
          ) : (
            <Button
              variant="link"
              nativeButton={false}
              render={
                <Link
                  to="/p/$projectId/reports/templates"
                  params={{ projectId }}
                  search={{ edit: added.templateId }}
                />
              }
            >
              Open template
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={undo.isPending}
            onClick={() => undo.mutate(added)}
          >
            Undo
          </Button>
        </div>
      ) : null}
    </article>
  );
}
