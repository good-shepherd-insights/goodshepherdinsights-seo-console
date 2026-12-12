/* eslint-disable max-lines -- the get-started steps stay colocated */
import { useState, type ReactElement, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";
import { AgentStrip } from "@/client/features/agents/AgentStrip";
import {
  AuditHealthCard,
  GscCard,
} from "@/client/features/dashboard/DashboardCards";
import { DashboardNewQueries } from "@/client/features/dashboard/DashboardNewQueries";
import { Ga4Card } from "@/client/features/dashboard/Ga4Card";
import {
  BacklinksCard,
  CompetitorsCard,
  DomainOverviewCard,
  KeywordResearchCard,
} from "@/client/features/dashboard/ToolRunCards";
import {
  LocalSeoCard,
  RankTrackingCard,
  SavedKeywordsCard,
} from "@/client/features/dashboard/TrackingCards";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";
import { AuditStatus } from "@/shared/audit-status";
import type { DashboardActivation } from "@/server/features/dashboard/services/DashboardService";
import type { DashboardSetup } from "@/server/features/dashboard/services/DashboardSetupService";
import {
  getDashboardOverview,
  getDashboardToolRuns,
} from "@/serverFunctions/dashboard";
import type { DashboardSetupStepId } from "@/types/schemas/dashboard";
import {
  validateAnswer,
  type ProjectAnswers,
} from "@/client/design/dashboard/projectQuestions";
import type { useProjectAnswers } from "@/client/design/dashboard/useProjectAnswers";

type Answers = ReturnType<typeof useProjectAnswers>;

const fieldClass = "flex min-w-0 flex-[1_1_220px] flex-col gap-1.5";
const fieldLabel = "text-sm text-muted-foreground";
const fromOnboarding = "text-sm text-success";

/** The dashboard cards a step filled, as the dashboard shows them. */
function AddedToDashboard({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-medium">Added to your dashboard</h3>
        <Link
          to="/p/$projectId"
          params={{ projectId }}
          className="text-sm underline-offset-4 hover:underline"
        >
          See dashboard
        </Link>
      </div>
      {children}
    </div>
  );
}

const tool = (label: string, link: ReactElement) => (
  <OpenTool label={label} link={link} />
);

/** A tool runs on its own page, where it shows what it uses; never here. */
function OpenTool({ link, label }: { link: ReactElement; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3.5">
      <span className="flex-1 text-sm text-muted-foreground">
        It runs on its own page, where you choose what to look up.
      </span>
      <Button variant="outline" nativeButton={false} render={link}>
        {label}
      </Button>
    </div>
  );
}

function useToolRuns(projectId: string) {
  return useQuery({
    queryKey: ["dashboardToolRuns", projectId],
    queryFn: () => getDashboardToolRuns({ data: { projectId } }),
    refetchOnMount: "always",
  });
}

function useOverview(projectId: string) {
  return useQuery({
    queryKey: ["dashboardOverview", projectId],
    queryFn: () => getDashboardOverview({ data: { projectId } }),
  });
}

function WebsiteBody({
  projectId,
  answers,
  onboardingCompleted,
}: {
  projectId: string;
  answers: Answers;
  onboardingCompleted: boolean;
}) {
  const current = answers.answers!;
  const [problem, setProblem] = useState<string>();
  if (current.website)
    return (
      <div className="flex flex-wrap items-end gap-3">
        <div className={fieldClass}>
          <span className={fieldLabel}>Website</span>
          <span className="rounded-lg border bg-background px-3.5 py-2.5">
            https://{current.website}
          </span>
          {onboardingCompleted ? (
            <span className={fromOnboarding}>From onboarding</span>
          ) : null}
        </div>
        <Link
          to="/p/$projectId/settings"
          params={{ projectId }}
          className="py-2.5 text-sm underline-offset-4 hover:underline"
        >
          Change in Project settings
        </Link>
      </div>
    );
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const entry = new FormData(event.currentTarget).get("website");
        const value = typeof entry === "string" ? entry.trim() : "";
        const invalid = value
          ? validateAnswer("website", value)
          : "Enter your website.";
        setProblem(invalid);
        if (invalid) return;
        answers.save.mutate(
          { from: current, to: { ...current, website: value } },
          { onSuccess: () => toast.success("Website saved") },
        );
      }}
    >
      <label className={fieldClass}>
        <span className={fieldLabel}>Website</span>
        <Input
          name="website"
          placeholder="example.com"
          maxLength={255}
          aria-invalid={problem !== undefined}
          onChange={() => setProblem(undefined)}
        />
      </label>
      <Button type="submit" disabled={answers.save.isPending}>
        Save
      </Button>
      {problem || answers.save.isError ? (
        <p role="alert" className="basis-full text-sm text-destructive">
          {problem ?? "Could not save. Try again."}
        </p>
      ) : null}
    </form>
  );
}

function BusinessBody({
  projectId,
  answers,
  onboardingCompleted,
}: {
  projectId: string;
  answers: Answers;
  onboardingCompleted: boolean;
}) {
  const current = answers.answers!;
  const [problem, setProblem] = useState<string>();
  const prefilled =
    onboardingCompleted &&
    Boolean(current.business_overview || current.competitors);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => {
          const entry = form.get(name);
          return typeof entry === "string" ? entry.trim() : "";
        };
        const next: ProjectAnswers = {
          ...current,
          business_overview: read("business_overview"),
          competitors: read("competitors"),
        };
        const invalid = validateAnswer("competitors", next.competitors);
        setProblem(invalid);
        if (invalid) return;
        answers.save.mutate(
          { from: current, to: next },
          { onSuccess: () => toast.success("Saved to Context") },
        );
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>
          What you sell, who buys it, and where
        </span>
        <Textarea
          name="business_overview"
          rows={3}
          defaultValue={current.business_overview}
          placeholder="e.g. Booking software for independent restaurants in the US and Canada."
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>Competitors</span>
        <Input
          name="competitors"
          defaultValue={current.competitors}
          placeholder="competitor.com, another.com"
          maxLength={4000}
          aria-invalid={problem !== undefined}
          onChange={() => setProblem(undefined)}
        />
      </label>
      {prefilled ? (
        <span className={fromOnboarding}>From onboarding</span>
      ) : null}
      {problem || answers.save.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {problem ?? "Could not save. Try again."}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={answers.save.isPending}>
          Save
        </Button>
        <Link
          to="/p/$projectId/context"
          params={{ projectId }}
          className="text-sm underline-offset-4 hover:underline"
        >
          See everything in Context
        </Link>
      </div>
    </form>
  );
}

function AuditStatusLine({
  projectId,
  domain,
}: {
  projectId: string;
  domain: string | null;
}) {
  const audit = useOverview(projectId).data?.audit ?? null;
  const status = audit
    ? audit.status === AuditStatus.Running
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
            {domain ? `https://${domain}` : "Add your website first"}
          </span>
        </div>
      </div>
      {audit && status ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm"
        >
          <span className={status.tone}>{status.text}</span>
          <span className="text-muted-foreground">
            {audit.pagesCrawled} pages checked ·{" "}
            {parseDbTimestamp(audit.startedAt).toLocaleDateString(undefined, {
              dateStyle: "medium",
            })}
          </span>
        </div>
      ) : null}
      <OpenTool
        label={audit ? "Scan again in Site audit" : "Open Site audit"}
        link={
          <Link
            to="/p/$projectId/audit"
            params={{ projectId }}
            search={domain ? { url: `https://${domain}` } : {}}
          />
        }
      />
    </>
  );
}

function AuditPreview({ projectId }: { projectId: string }) {
  const overview = useOverview(projectId).data;
  if (!overview) return null;
  return (
    <AddedToDashboard projectId={projectId}>
      <AuditHealthCard projectId={projectId} audit={overview.audit} />
    </AddedToDashboard>
  );
}

function ToolRunsPreview({
  projectId,
  step,
}: {
  projectId: string;
  step: "keywords" | "backlinks" | "competitors";
}) {
  const runs = useToolRuns(projectId).data;
  if (!runs) return null;
  return (
    <AddedToDashboard projectId={projectId}>
      {step === "keywords" ? (
        <>
          <KeywordResearchCard
            projectId={projectId}
            run={runs.keywordResearch}
          />
          <SavedKeywordsCard projectId={projectId} />
        </>
      ) : step === "backlinks" ? (
        <BacklinksCard projectId={projectId} run={runs.backlinks} />
      ) : (
        <>
          <DomainOverviewCard projectId={projectId} run={runs.domainOverview} />
          <CompetitorsCard
            projectId={projectId}
            competitors={runs.competitors}
          />
        </>
      )}
    </AddedToDashboard>
  );
}

/**
 * The current step's own content: what goes in its panel, and the dashboard
 * cards it filled, shown under the panel once they have something.
 */
export function stepContent({
  step,
  projectId,
  activation,
  setup,
  answers,
}: {
  step: DashboardSetupStepId;
  projectId: string;
  activation: DashboardActivation;
  setup: DashboardSetup;
  answers: Answers;
}): { main: ReactNode; added?: ReactNode } {
  const { ready, onboardingCompleted } = setup;
  switch (step) {
    case "website":
      return {
        main: (
          <WebsiteBody
            projectId={projectId}
            answers={answers}
            onboardingCompleted={onboardingCompleted}
          />
        ),
      };
    case "business":
      return {
        main: (
          <BusinessBody
            projectId={projectId}
            answers={answers}
            onboardingCompleted={onboardingCompleted}
          />
        ),
      };
    case "gsc":
      return {
        main: <GoogleConnectionCard provider="gsc" projectId={projectId} />,
        added: ready.gsc ? (
          <AddedToDashboard projectId={projectId}>
            <GscCard
              projectId={projectId}
              connected
              siteUrl={activation.gsc.siteUrl}
            />
            <DashboardNewQueries
              projectId={projectId}
              connected
              siteUrl={activation.gsc.siteUrl}
            />
          </AddedToDashboard>
        ) : null,
      };
    case "ga4":
      return {
        main: <GoogleConnectionCard provider="ga4" projectId={projectId} />,
        added: ready.ga4 ? (
          <AddedToDashboard projectId={projectId}>
            <Ga4Card
              projectId={projectId}
              connected
              propertyName={activation.ga4.propertyDisplayName}
            />
          </AddedToDashboard>
        ) : null,
      };
    case "audit":
      return {
        main: (
          <AuditStatusLine projectId={projectId} domain={activation.domain} />
        ),
        added: ready.audit ? <AuditPreview projectId={projectId} /> : null,
      };
    case "keywords":
      return {
        main: tool(
          "Open Keyword research",
          <Link to="/p/$projectId/keywords" params={{ projectId }} />,
        ),
        added:
          ready.keywordResearch || ready.savedKeywords ? (
            <ToolRunsPreview projectId={projectId} step="keywords" />
          ) : null,
      };
    case "rank_tracking":
      return {
        main: tool(
          "Open Rank tracking",
          <Link to="/p/$projectId/rank-tracking" params={{ projectId }} />,
        ),
        added: ready.rankTracking ? (
          <AddedToDashboard projectId={projectId}>
            <RankTrackingCard projectId={projectId} />
          </AddedToDashboard>
        ) : null,
      };
    case "local_seo":
      return {
        main: tool(
          "Open Local SEO",
          <Link to="/p/$projectId/local-seo" params={{ projectId }} />,
        ),
        added: ready.localSeo ? (
          <AddedToDashboard projectId={projectId}>
            <LocalSeoCard projectId={projectId} />
          </AddedToDashboard>
        ) : null,
      };
    case "backlinks":
      return {
        main: tool(
          "Open Backlinks",
          <Link to="/p/$projectId/backlinks" params={{ projectId }} />,
        ),
        added: ready.backlinks ? (
          <ToolRunsPreview projectId={projectId} step="backlinks" />
        ) : null,
      };
    case "competitors":
      return {
        main: tool(
          "Open Domain overview",
          <Link to="/p/$projectId/domain" params={{ projectId }} />,
        ),
        added:
          ready.domainOverview || ready.competitors ? (
            <ToolRunsPreview projectId={projectId} step="competitors" />
          ) : null,
      };
    case "agent":
      return { main: <AgentStrip /> };
  }
}
