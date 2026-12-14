import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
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
} from "@/client/features/dashboard/ToolRunCards";
import {
  getDashboardOverview,
  getDashboardToolRuns,
} from "@/serverFunctions/dashboard";
import { GoogleConnectionCard } from "@/client/features/integrations/GoogleConnectionCard";
import type { DashboardActivation } from "@/server/features/dashboard/services/DashboardService";
import type { DashboardSetup } from "@/server/features/dashboard/services/DashboardSetupService";
import type { DashboardSetupStepId } from "@/types/schemas/dashboard";
import {
  validateAnswer,
  type ProjectAnswers,
} from "@/client/design/dashboard/projectQuestions";
import type { useProjectAnswers } from "@/client/design/dashboard/useProjectAnswers";

import {
  InlineAuditStep,
  InlineBacklinksStep,
  InlineDomainStep,
} from "./InlineToolSteps";
import {
  InlineKeywordsStep,
  InlineLocalSeoStep,
  InlineRankTrackingStep,
} from "./InlineFormSteps";

type Answers = ReturnType<typeof useProjectAnswers>;

const fieldClass = "flex min-w-0 flex-[1_1_220px] flex-col gap-1.5";
const fieldLabel = "text-sm text-muted-foreground";
const fromOnboarding = "text-sm text-success";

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

/** A finished run's results, as its dashboard card shows them. */
function AuditResults({ projectId }: { projectId: string }) {
  const overview = useQuery({
    queryKey: ["dashboardOverview", projectId],
    queryFn: () => getDashboardOverview({ data: { projectId } }),
  }).data;
  return overview ? (
    <AuditHealthCard projectId={projectId} audit={overview.audit} />
  ) : null;
}

function ToolRunResults({
  projectId,
  step,
}: {
  projectId: string;
  step: "backlinks" | "competitors";
}) {
  const runs = useQuery({
    queryKey: ["dashboardToolRuns", projectId],
    queryFn: () => getDashboardToolRuns({ data: { projectId } }),
  }).data;
  if (!runs) return null;
  return step === "backlinks" ? (
    <BacklinksCard projectId={projectId} run={runs.backlinks} />
  ) : (
    <>
      <DomainOverviewCard projectId={projectId} run={runs.domainOverview} />
      <CompetitorsCard projectId={projectId} competitors={runs.competitors} />
    </>
  );
}

/** The current step's own content, shown in its panel. */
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
}): ReactNode {
  const { onboardingCompleted, ready } = setup;
  const domain = activation.domain;
  switch (step) {
    case "website":
      return (
        <WebsiteBody
          projectId={projectId}
          answers={answers}
          onboardingCompleted={onboardingCompleted}
        />
      );
    case "business":
      return (
        <BusinessBody
          projectId={projectId}
          answers={answers}
          onboardingCompleted={onboardingCompleted}
        />
      );
    case "gsc":
      return (
        <>
          <GoogleConnectionCard provider="gsc" projectId={projectId} />
          {ready.gsc ? (
            <>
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
            </>
          ) : null}
        </>
      );
    case "ga4":
      return (
        <>
          <GoogleConnectionCard provider="ga4" projectId={projectId} />
          {ready.ga4 ? (
            <Ga4Card
              projectId={projectId}
              connected
              propertyName={activation.ga4.propertyDisplayName}
            />
          ) : null}
        </>
      );
    case "audit":
      return (
        <>
          <InlineAuditStep projectId={projectId} domain={domain} />
          {ready.audit ? <AuditResults projectId={projectId} /> : null}
        </>
      );
    case "keywords":
      return <InlineKeywordsStep projectId={projectId} />;
    case "rank_tracking":
      return <InlineRankTrackingStep projectId={projectId} domain={domain} />;
    case "local_seo":
      return <InlineLocalSeoStep projectId={projectId} />;
    case "backlinks":
      return (
        <>
          <InlineBacklinksStep projectId={projectId} domain={domain} />
          {ready.backlinks ? (
            <ToolRunResults projectId={projectId} step="backlinks" />
          ) : null}
        </>
      );
    case "competitors":
      return (
        <>
          <InlineDomainStep projectId={projectId} domain={domain} />
          {ready.domainOverview || ready.competitors ? (
            <ToolRunResults projectId={projectId} step="competitors" />
          ) : null}
        </>
      );
    case "agent":
      return <AgentStrip />;
  }
}
