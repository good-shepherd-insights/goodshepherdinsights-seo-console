import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Spinner } from "@/client/components/Spinner";
import { Button } from "@/client/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldSeparator,
} from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import { Textarea } from "@/client/components/ui/textarea";
import { InsufficientCreditsError } from "@/client/features/billing/InsufficientCreditsError";
import { WizardFooter } from "@/client/features/onboarding/WizardFooter";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import type { ProjectSummary } from "@/client/features/projects/types";
import { WebsiteResearchProgress } from "@/client/features/projects/WebsiteResearchProgress";
import { WebsiteSetupReview } from "@/client/features/projects/WebsiteSetupReview";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import { updateProjectContext } from "@/serverFunctions/projectContext";
import { saveOnboardingWebsite } from "@/serverFunctions/projects";
import {
  researchProjectWebsite,
  saveProjectWebsiteSetup,
} from "@/serverFunctions/projectWebsite";
import { GoalPicker } from "@/client/features/projects/GoalPicker";
import type { SaveProjectWebsiteSetup } from "@/types/schemas/projectWebsite";

/**
 * Second onboarding step: read the website saved in the first, draft the
 * business context from it, and let the user check it before it is saved.
 * Without a website, or when the site can't be read, the user describes it.
 */
export function BusinessOnboardingStep({
  onNext,
  onBack,
}: {
  onNext: () => void;
  onBack: () => void;
}) {
  const project = useQuery(projectsQueryOptions()).data?.[0];
  return project ? (
    <BusinessContext
      key={project.id}
      project={project}
      onNext={onNext}
      onBack={onBack}
    />
  ) : (
    <Spinner size="sm" label="Checking…" />
  );
}

function BusinessContext({
  project,
  onNext,
  onBack,
}: {
  project: ProjectSummary;
  onNext: () => void;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const projectId = project.id;
  const [goal, setGoal] = useState("");
  const [described, setDescribed] = useState("");
  // Reading starts only on the Start research click, never on arrival.
  const [started, setStarted] = useState(false);
  // Research is paid, so it runs once: no retries, and Back then Continue
  // shows the same draft instead of reading the site again.
  const research = useQuery({
    queryKey: ["onboardingResearch", projectId, project.domain],
    queryFn: () =>
      researchProjectWebsite({
        data: { projectId, website: project.domain ?? "", flow: "onboarding" },
      }),
    enabled: Boolean(project.domain) && started,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const saveGoal = async () => {
    if (goal.trim())
      await updateProjectContext({
        data: {
          projectId,
          updates: [{ section: "current_goal", content: goal.trim() }],
        },
      });
  };
  const done = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["projectContext", projectId],
    });
    onNext();
  };
  const save = useMutation({
    mutationFn: async (
      accepted: Omit<SaveProjectWebsiteSetup, "projectId">,
    ) => {
      await saveProjectWebsiteSetup({ data: { ...accepted, projectId } });
      await saveGoal();
    },
    onSuccess: done,
  });
  const describe = useMutation({
    mutationFn: async () => {
      await updateProjectContext({
        data: {
          projectId,
          updates: [
            { section: "business_overview", content: described.trim() },
          ],
        },
      });
      await saveGoal();
    },
    onSuccess: done,
  });

  const goalField = (
    <Field>
      <FieldLabel id="onboarding-goal-label">
        What are your goals right now?
      </FieldLabel>
      <FieldDescription>
        Pick all that apply. Only you know this, so we ask.
      </FieldDescription>
      <GoalPicker labelId="onboarding-goal-label" onChange={setGoal} />
    </Field>
  );

  if (research.data)
    return (
      <WebsiteSetupReview
        bare
        projectId={projectId}
        research={research.data}
        draftedOverview
        title={`Here’s what we found about ${research.data.name}`}
        saving={save.isPending}
        error={save.isError}
        onSave={(accepted) => save.mutate(accepted)}
        onBack={onBack}
      >
        {goalField}
      </WebsiteSetupReview>
    );
  if (research.isFetching)
    return <WebsiteResearchProgress missingOverview missingCompetitors />;
  const readFailed =
    research.isError &&
    Boolean(project.domain) &&
    getErrorCode(research.error) !== "INSUFFICIENT_CREDITS";
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        describe.mutate();
      }}
    >
      {readFailed ? (
        <SiteReadFailed
          project={project}
          error={research.error}
          onStart={() => setStarted(true)}
          onRetry={() => void research.refetch()}
        />
      ) : (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Tell us about your business
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {research.isError
              ? "We couldn’t read your website, so describe it in a few lines."
              : "Without a website, a few lines are enough to get started."}
          </p>
        </div>
      )}
      {getErrorCode(research.error) === "INSUFFICIENT_CREDITS" && (
        <InsufficientCreditsError title="We couldn’t read your website" />
      )}
      <Field>
        <FieldLabel htmlFor="onboarding-business">
          What do you sell, to whom, and where?
        </FieldLabel>
        <Textarea
          id="onboarding-business"
          value={described}
          onChange={(event) => setDescribed(event.target.value)}
          rows={4}
          maxLength={4000}
          required
        />
      </Field>
      {goalField}
      <WizardFooter
        onBack={onBack}
        continueAction={
          <div className="flex gap-2">
            {project.domain && !started && !research.isError && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStarted(true)}
              >
                Start research
              </Button>
            )}
            {research.isError && project.domain && !readFailed && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void research.refetch()}
              >
                Try reading again
              </Button>
            )}
            <Button
              type="submit"
              disabled={!described.trim() || describe.isPending}
            >
              Continue
            </Button>
          </div>
        }
      />
    </form>
  );
}

/**
 * Why the website couldn't be read, with its address to fix and read again.
 * A new address is saved to the project, which starts the read over; the
 * same one just reads again. The description and goals below stay as typed.
 */
function SiteReadFailed({
  project,
  error,
  onStart,
  onRetry,
}: {
  project: ProjectSummary;
  error: unknown;
  /** A Try again click starts the read, also for a new address. */
  onStart: () => void;
  onRetry: () => void;
}) {
  const queryClient = useQueryClient();
  const [address, setAddress] = useState(project.domain ?? "");
  // The server says what happened, then what to do, as two sentences.
  const [said, ...next] = getStandardErrorMessage(error).split(/(?<=\.) /);
  const retry = useMutation({
    mutationFn: async () => {
      onStart();
      const domain = address.trim();
      if (domain === project.domain) return onRetry();
      const saved = await saveOnboardingWebsite({
        data: {
          projectId: project.id,
          domain,
          locationCode: project.locationCode,
          languageCode: project.languageCode,
        },
      });
      // A new domain is a new read: the research query is keyed on it.
      queryClient.setQueryData(projectsQueryOptions().queryKey, (projects) =>
        projects?.map((p) => (p.id === saved.id ? saved : p)),
      );
    },
    meta: { errorToast: false },
  });
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{said}</h1>
        {next.length > 0 && (
          <p className="mt-2 text-sm text-muted-foreground">{next.join(" ")}</p>
        )}
      </div>
      <Field data-invalid={retry.isError || undefined}>
        <FieldLabel htmlFor="onboarding-retry-website">Website</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="onboarding-retry-website"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => {
              // Enter retries the read; the form around it is the description.
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (address.trim()) retry.mutate();
            }}
            placeholder="example.com"
            maxLength={255}
            aria-invalid={retry.isError || undefined}
          />
          <Button
            type="button"
            disabled={!address.trim()}
            pending={retry.isPending}
            onClick={() => retry.mutate()}
          >
            Try again
          </Button>
        </div>
        {retry.isError && (
          <FieldError>
            {getErrorCode(retry.error) === "VALIDATION_ERROR"
              ? "Enter a valid domain, like acme.com."
              : getStandardErrorMessage(retry.error)}
          </FieldError>
        )}
      </Field>
      <FieldSeparator>or describe your business</FieldSeparator>
    </div>
  );
}
