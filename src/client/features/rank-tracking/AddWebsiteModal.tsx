import { useState } from "react";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { useQuery } from "@tanstack/react-query";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { toast } from "sonner";
import { useAppForm } from "@/client/components/form/useAppForm";
import { QueryError } from "@/client/components/QueryState";
import { Spinner } from "@/client/components/Spinner";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { useKeywordArea } from "@/client/features/keywords/hooks/useKeywordArea";
import { getLanguageCode } from "@/client/features/keywords/locations";
import { keywordSuggestionsQueryOptions } from "@/client/features/keywords/page/KeywordSuggestions";
import { useKeywordSuggestions } from "@/client/features/projects/contextSuggestions";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import type { ProjectSummary } from "@/client/features/projects/types";
import { getFieldError } from "@/client/lib/forms";
import { addTrackingKeywords } from "@/serverFunctions/rank-tracking";
import {
  getIsoCountryCode,
  SERP_LANGUAGE_OPTIONS,
} from "@/shared/keyword-locations";
import {
  estimateRankCheckCredits,
  keywordLimitMessage,
} from "@/shared/rank-tracking";
import { domainField, normalizeDomain } from "@/types/schemas/domain";
import {
  DeviceTiles,
  FROM,
  KeywordPicker,
  LABEL,
  type Level,
  LINK,
  MoreOptions,
  PlaceField,
} from "./AddWebsiteFields";
import { LANGUAGE_ITEMS } from "./RankTrackingConfigFields";
import {
  useSaveConfigMutations,
  type SaveConfigInput,
} from "./useSaveConfigMutations";

type Props = {
  projectId: string;
  onClose: () => void;
  onSaved: (createdConfigId?: string) => void;
  onConfigCreated?: () => void;
};

type Values = {
  domain: string;
  level: Level;
  locationCode: number;
  locationName: string | undefined;
  languageCode: string;
  devices: SaveConfigInput["devices"];
  serpDepth: number;
  chips: string[];
  picked: string[];
};

function validate(values: Values) {
  const fields: Partial<Record<keyof Values, string>> = {};
  if (!values.domain.trim()) fields.domain = "Enter your website";
  else if (!domainField.safeParse(values.domain).success)
    fields.domain = "Enter a valid domain, like example.com";
  if (values.level !== "country" && !values.locationName)
    fields.locationName = `Pick a ${values.level}`;
  if (!values.picked.length) fields.picked = "Pick or add at least one keyword";
  return Object.keys(fields).length > 0 ? { fields } : undefined;
}

/**
 * Starts rank tracking for the project's website. Everything is prefilled from
 * free reads; nothing paid runs until a check is asked for later.
 */
export function AddWebsiteModal(props: Props) {
  const { projectId, onClose } = props;
  const projectsQuery = useQuery(projectsQueryOptions());
  const project = projectsQuery.data?.find((p) => p.id === projectId);
  // The defaults come from these reads, so the form waits for them.
  const area = useKeywordArea(projectId);
  const suggestionsPending = useQuery(
    keywordSuggestionsQueryOptions(projectId),
  ).isPending;
  const suggestions = useKeywordSuggestions(projectId);

  if (!project || area.isPending || suggestionsPending) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="sr-only">
              Track your Google rankings
            </DialogTitle>
          </DialogHeader>
          <div className="flex min-h-40 items-center justify-center">
            {projectsQuery.isError ? (
              <QueryError
                error={projectsQuery.error}
                fallback="Failed to load the project."
                onRetry={() => void projectsQuery.refetch()}
                isRetrying={projectsQuery.isFetching}
              />
            ) : (
              <Spinner />
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <AddWebsiteForm
      {...props}
      project={project}
      // A US state name, so it only fits a US project.
      businessState={
        getIsoCountryCode(project.locationCode) === "us"
          ? (area.data?.businessState ?? undefined)
          : undefined
      }
      suggestions={suggestions}
    />
  );
}

function AddWebsiteForm({
  projectId,
  project,
  businessState,
  suggestions,
  onClose,
  onSaved,
  onConfigCreated,
}: Props & {
  project: ProjectSummary;
  businessState: string | undefined;
  suggestions: string[];
}) {
  const fromProject = domainField.safeParse(project.domain ?? "").success;
  const [editDomain, setEditDomain] = useState(!fromProject);
  const [placeTouched, setPlaceTouched] = useState(false);
  const { createMutation } = useSaveConfigMutations({
    projectId,
    onCreated: () => onConfigCreated?.(),
    onUpdated: () => {},
  });

  const defaultValues: Values = {
    domain: fromProject ? (project.domain ?? "") : "",
    level: businessState ? "state" : "country",
    locationCode: project.locationCode,
    locationName: businessState,
    languageCode: project.languageCode,
    devices: "mobile",
    serpDepth: 40,
    chips: suggestions,
    picked: suggestions,
  };
  const form = useAppForm({
    defaultValues,
    validationLogic: revalidateLogic(),
    validators: { onDynamic: ({ value }) => validate(value) },
    onSubmit: async ({ value }) => {
      const { id } = await createMutation.mutateAsync({
        domain: domainField.parse(value.domain),
        devices: value.devices,
        serpDepth: value.serpDepth,
        locationCode: value.locationCode,
        languageCode: value.languageCode,
        targetingMode: value.locationName ? "local" : "national",
        locationName: value.locationName,
        schedule: "manual",
        scheduleTime: undefined,
      });
      try {
        const { overLimit } = await addTrackingKeywords({
          data: { projectId, configId: id, keywords: value.picked },
        });
        if (overLimit)
          toast.warning(
            `${overLimit.notAdded} keyword${overLimit.notAdded === 1 ? "" : "s"} not added. ${keywordLimitMessage(overLimit.limit)}`,
          );
      } catch {
        // The tracker exists now, so submitting again would add a second one.
        toast.error(
          "Your website is tracked, but the keywords were not saved. Add them on the next page.",
        );
      }
      onSaved(id);
    },
  });
  const values = useStore(form.store, (state) => state.values);
  const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
  const count = values.picked.length;
  const credits = estimateRankCheckCredits(
    values.picked,
    values.devices,
    values.serpDepth,
  ).costCredits;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <form.AppForm>
          <form.Form className="flex flex-col gap-5">
            <DialogHeader>
              <DialogTitle>Track your Google rankings</DialogTitle>
              <DialogDescription>
                We check where your site shows up for each keyword.
              </DialogDescription>
            </DialogHeader>

            {editDomain ? (
              <form.AppField
                name="domain"
                listeners={{
                  onBlur: ({ value }) => {
                    try {
                      form.setFieldValue("domain", normalizeDomain(value), {
                        dontValidate: true,
                      });
                    } catch {
                      // Keep invalid partial input editable; submit shows the error.
                    }
                  },
                }}
              >
                {(field) => (
                  <field.TextField
                    label="Website"
                    placeholder="example.com"
                    className="h-11"
                    // Only after Change, which removed the focused button.
                    autoFocus={fromProject}
                  />
                )}
              </form.AppField>
            ) : (
              <div className="flex flex-col gap-1.5">
                <span className={LABEL}>Website</span>
                <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border bg-background px-3.5">
                  <span className="truncate font-medium">{values.domain}</span>
                  <button
                    type="button"
                    className={LINK}
                    aria-label="Change website"
                    onClick={() => setEditDomain(true)}
                  >
                    Change
                  </button>
                </div>
                <span className={FROM}>From your project</span>
              </div>
            )}

            <form.Field name="locationName">
              {(field) => (
                <PlaceField
                  level={values.level}
                  locationCode={values.locationCode}
                  locationName={field.state.value}
                  fromBusiness={Boolean(businessState) && !placeTouched}
                  error={getFieldError(field.state.meta.errors)}
                  onLevelChange={(level) => {
                    form.setFieldValue("level", level);
                    field.handleChange(undefined);
                    setPlaceTouched(true);
                  }}
                  onCountryChange={(locationCode) => {
                    form.setFieldValue("locationCode", locationCode);
                    form.setFieldValue(
                      "languageCode",
                      getLanguageCode(locationCode),
                    );
                    setPlaceTouched(true);
                  }}
                  onLocationNameChange={(locationName) => {
                    field.handleChange(locationName);
                    setPlaceTouched(true);
                  }}
                />
              )}
            </form.Field>

            <form.Field name="picked">
              {(field) => (
                <KeywordPicker
                  chips={values.chips}
                  picked={field.state.value}
                  suggested={suggestions.length > 0}
                  error={getFieldError(field.state.meta.errors)}
                  onChipsChange={(chips) => form.setFieldValue("chips", chips)}
                  onPickedChange={field.handleChange}
                />
              )}
            </form.Field>

            <DeviceTiles
              value={values.devices}
              onChange={(devices) => form.setFieldValue("devices", devices)}
            />

            <MoreOptions
              serpDepth={values.serpDepth}
              onSerpDepthChange={(depth) =>
                form.setFieldValue("serpDepth", depth)
              }
              language={
                SERP_LANGUAGE_OPTIONS.find(
                  (option) => option.code === values.languageCode,
                )?.label ?? values.languageCode
              }
              languageFromProject={values.languageCode === project.languageCode}
              languageField={
                <form.AppField name="languageCode">
                  {(field) => (
                    <field.SelectField
                      label="Language"
                      items={LANGUAGE_ITEMS}
                    />
                  )}
                </form.AppField>
              }
            />

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <form.SubmitButton className="h-11">
                Track {count} {count === 1 ? "keyword" : "keywords"}
                {/* Self-hosted has no credits, so it shows no estimate. */}
                {isHostedClientAuthMode() && (
                  <span className="font-normal opacity-80">
                    · up to {credits.toLocaleString()} credits a check
                  </span>
                )}
              </form.SubmitButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
