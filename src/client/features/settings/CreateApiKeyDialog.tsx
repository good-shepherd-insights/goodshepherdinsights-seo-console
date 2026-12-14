import { useMutation, useQueryClient } from "@tanstack/react-query";
import { revalidateLogic } from "@tanstack/react-form";
import { useState } from "react";
import { z } from "zod";
import { CopyButton } from "@/client/components/CopyButton";
import { useAppForm } from "@/client/components/form/useAppForm";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { useOrganizations } from "@/client/features/settings/useOrganizations";
import { captureClientEvent } from "@/client/lib/posthog";
import { authClient } from "@/lib/auth-client";
import { DASHBOARD_URL } from "@/shared/branding";

// Better Auth rejects longer names with INVALID_NAME_LENGTH.
export const MAX_KEY_NAME_LENGTH = 32;

const DAY_SECONDS = 24 * 60 * 60;
const ALL_PROJECTS = "all";

/** A local calendar date, YYYY-MM-DD, some days from today. */
export function localDate(daysFromToday: number) {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  return date.toLocaleDateString("en-CA");
}

export const nameSchema = z.string().trim().min(1, "Name is required");

const createKeySchema = z.object({
  name: nameSchema,
  projectId: z.string(),
  // Better Auth takes 1 to 365 days.
  expires: z
    .string()
    .refine(
      (value) =>
        value === "" || (value >= localDate(1) && value <= localDate(364)),
      "Pick a date within the next year",
    ),
});

/** Seconds to the end of the chosen day, inside Better Auth's 1 to 365 days. */
function expiresInSeconds(expires: string) {
  if (!expires) return undefined;
  const seconds = Math.floor(
    (new Date(`${expires}T23:59:59`).getTime() - Date.now()) / 1000,
  );
  return Math.min(Math.max(seconds, DAY_SECONDS), 365 * DAY_SECONDS);
}

/** Names the key, then shows it once. Render it only while it is open. */
export function CreateApiKeyDialog({
  projects,
  onClose,
}: {
  projects: { id: string; name: string }[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<{
    key: string;
    projectId: string | null;
  } | null>(null);
  const { hasMultiple: showOrganization, activeOrganizationName } =
    useOrganizations();
  const origin =
    typeof window === "undefined" ? DASHBOARD_URL : window.location.origin;

  const createMutation = useMutation({
    mutationFn: async (value: z.infer<typeof createKeySchema>) => {
      const result = await authClient.apiKey.create({
        name: value.name.trim(),
        expiresIn: expiresInSeconds(value.expires),
        metadata:
          value.projectId === ALL_PROJECTS
            ? undefined
            : { projectId: value.projectId },
      });
      if (result.error || !result.data?.key) {
        throw new Error(result.error?.message ?? "Failed to create the key");
      }
      return {
        key: result.data.key,
        projectId: value.projectId === ALL_PROJECTS ? null : value.projectId,
      };
    },
    onSuccess: (key) => {
      setCreated(key);
      captureClientEvent("mcp:api_key_created");
      void queryClient.invalidateQueries({ queryKey: ["apiKeys"] });
    },
  });

  const form = useAppForm({
    defaultValues: { name: "", projectId: ALL_PROJECTS, expires: "" },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: createKeySchema },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync(value);
    },
  });

  return (
    <Dialog
      open
      // The key is shown once, so only Done closes the reveal step. Escape
      // and an outside click close the name step.
      onOpenChange={(open) => {
        if (!open && created == null) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        // A minmax(0, 1fr) track, so the long key scrolls in its box and does
        // not push the Copy and Done buttons out of the dialog.
        className="grid-cols-1 sm:max-w-md"
      >
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Copy your new API key</DialogTitle>
              <DialogDescription>
                It won't be shown again. Send it as{" "}
                <span className="font-mono text-xs">Authorization: Bearer</span>{" "}
                to{" "}
                <span className="font-mono text-xs break-all">
                  {origin}/mcp
                </span>{" "}
                or the REST API at{" "}
                <span className="font-mono text-xs break-all">
                  {origin}/api/v1
                </span>
                .
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-2">
              <code
                className="min-w-0 flex-1 overflow-x-auto rounded bg-muted px-2.5 py-2 font-mono text-xs"
                data-ph-mask
              >
                {created.key}
              </code>
              <CopyButton
                value={created.key}
                successMessage="API key copied"
                label="Copy API key"
                variant="ghost"
                size="icon-sm"
              />
            </div>
            {created.projectId ? (
              <div className="grid gap-1.5">
                <p className="text-sm text-muted-foreground">
                  This key works only on one project. Send its ID as projectId
                  on every call.
                </p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 overflow-x-auto rounded bg-muted px-2.5 py-2 font-mono text-xs">
                    {created.projectId}
                  </code>
                  <CopyButton
                    value={created.projectId}
                    successMessage="Project ID copied"
                    label="Copy project ID"
                    variant="ghost"
                    size="icon-sm"
                  />
                </div>
              </div>
            ) : null}
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form.AppForm>
            <form.Form className="grid gap-4">
              <DialogHeader>
                <DialogTitle>Create API key</DialogTitle>
              </DialogHeader>
              <form.AppField name="name">
                {(field) => (
                  <field.TextField
                    label="Name"
                    placeholder="Claude Code on laptop"
                    maxLength={MAX_KEY_NAME_LENGTH}
                    required
                    autoFocus
                  />
                )}
              </form.AppField>
              <form.AppField name="projectId">
                {(field) => (
                  <field.SelectField
                    label="Project"
                    description="A key for one project can't open the others."
                    items={[
                      { value: ALL_PROJECTS, label: "All projects" },
                      ...projects.map((project) => ({
                        value: project.id,
                        label: project.name,
                      })),
                    ]}
                  />
                )}
              </form.AppField>
              <form.AppField name="expires">
                {(field) => (
                  <field.TextField
                    label="Expires"
                    description="Leave empty for a key that doesn't expire."
                    type="date"
                    min={localDate(1)}
                    max={localDate(364)}
                  />
                )}
              </form.AppField>
              {showOrganization ? (
                <p className="text-sm text-muted-foreground">
                  This key works in {activeOrganizationName}.
                </p>
              ) : null}
              <DialogFooter>
                <Button variant="ghost" onClick={onClose}>
                  Cancel
                </Button>
                <form.SubmitButton>Create</form.SubmitButton>
              </DialogFooter>
            </form.Form>
          </form.AppForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
