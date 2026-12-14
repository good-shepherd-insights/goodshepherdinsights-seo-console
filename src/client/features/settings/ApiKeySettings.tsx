import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryState } from "@/client/components/QueryState";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { revalidateLogic } from "@tanstack/react-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { FormDialog } from "@/client/components/FormDialog";
import { SectionHeader } from "@/client/components/PageHeader";
import { useAppForm } from "@/client/components/form/useAppForm";
import { Button } from "@/client/components/ui/button";
import { RowActionsMenu } from "@/client/components/RowActionsMenu";
import { DropdownMenuItem } from "@/client/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCard,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/client/components/ui/table";
import { useOrganizations } from "@/client/features/settings/useOrganizations";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { captureClientEvent } from "@/client/lib/posthog";
import { authClient } from "@/lib/auth-client";

import {
  CreateApiKeyDialog,
  MAX_KEY_NAME_LENGTH,
  nameSchema,
} from "@/client/features/settings/CreateApiKeyDialog";

// Stamped server-side when the key is created (see the /api-key/create hook
// in lib/auth.ts). Older keys were backfilled; only keys whose user had no
// organization at the time have none. projectId is set on keys limited to
// one project.
const apiKeyMetadataSchema = z.looseObject({
  organizationId: z.string().optional(),
  projectId: z.string().optional(),
});

export function ApiKeySettings() {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const projectsQuery = useQuery(projectsQueryOptions());
  const projects = projectsQuery.data ?? [];
  // Another org's project, or one no longer listed, shows its ID.
  const projectName = (projectId: string) =>
    projects.find((project) => project.id === projectId)?.name ?? projectId;
  const { hasMultiple: showOrganization, organizationName } =
    useOrganizations();

  const apiKeysQuery = useQuery({
    queryKey: ["apiKeys"],
    queryFn: async () => {
      const result = await authClient.apiKey.list();
      if (result.error) {
        throw new Error(result.error.message ?? "Failed to load API keys");
      }
      return result.data.apiKeys.map((key) => {
        const metadata = apiKeyMetadataSchema.safeParse(key.metadata).data;
        return {
          id: key.id,
          name: key.name,
          start: key.start,
          createdAt: new Date(key.createdAt),
          lastRequest: key.lastRequest ? new Date(key.lastRequest) : null,
          expiresAt: key.expiresAt ? new Date(key.expiresAt) : null,
          organizationId: metadata?.organizationId ?? null,
          projectId: metadata?.projectId ?? null,
        };
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (keyId: string) => {
      const result = await authClient.apiKey.delete({ keyId });
      if (result.error) {
        throw new Error(result.error.message ?? "Failed to revoke the key");
      }
    },
    onSuccess: () => {
      captureClientEvent("mcp:api_key_revoked");
      toast.success("API key revoked");
      setRevoking(null);
      void queryClient.invalidateQueries({ queryKey: ["apiKeys"] });
    },
  });

  return (
    <section className="space-y-3">
      <SectionHeader title="API keys" />
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-sm">
            Call the API or connect an agent without signing in
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            For scripts, the REST API at /api/v1, and agents like Hermes that
            can't use the normal sign-in.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsCreateOpen(true)}>
          Create API key
        </Button>
      </div>

      <QueryState
        query={apiKeysQuery}
        errorFallback="We couldn't load your API keys."
      >
        {(apiKeys) =>
          apiKeys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No API keys yet.</p>
          ) : (
            <TableCard>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Key</TableHead>
                    {showOrganization ? (
                      <TableHead>Organization</TableHead>
                    ) : null}
                    <TableHead>Project</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Last used</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {apiKeys.map((key) => (
                    <TableRow key={key.id}>
                      <TableCell className="max-w-[220px] truncate font-medium">
                        {key.name || "Unnamed key"}
                      </TableCell>
                      <TableCell
                        className="font-mono text-xs text-muted-foreground"
                        data-ph-mask
                      >
                        {key.start || "oseo_"}…
                      </TableCell>
                      {showOrganization ? (
                        <TableCell className="text-xs text-muted-foreground">
                          {organizationName(key.organizationId) ?? "—"}
                        </TableCell>
                      ) : null}
                      <TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">
                        {key.projectId
                          ? projectName(key.projectId)
                          : "All projects"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {key.createdAt.toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {key.lastRequest
                          ? key.lastRequest.toLocaleDateString()
                          : "Never"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {key.expiresAt
                          ? key.expiresAt.toLocaleDateString()
                          : "Never"}
                      </TableCell>
                      <TableCell>
                        <RowActionsMenu
                          label={`Actions for ${key.name || "API key"}`}
                        >
                          <DropdownMenuItem
                            onClick={() =>
                              setRenaming({ id: key.id, name: key.name ?? "" })
                            }
                          >
                            <Pencil />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() =>
                              setRevoking({
                                id: key.id,
                                name: key.name || "Unnamed key",
                              })
                            }
                          >
                            <Trash2 />
                            Revoke key
                          </DropdownMenuItem>
                        </RowActionsMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableCard>
          )
        }
      </QueryState>

      {revoking ? (
        <ConfirmDialog
          title={`Revoke \u201c${revoking.name}\u201d?`}
          confirmLabel="Revoke key"
          destructive
          pending={revokeMutation.isPending}
          onClose={() => setRevoking(null)}
          onConfirm={() => revokeMutation.mutate(revoking.id)}
        >
          Clients using it will stop working.
        </ConfirmDialog>
      ) : null}

      {renaming ? (
        <RenameDialog
          title="Rename API key"
          name={renaming.name}
          onRename={async (name) => {
            const result = await authClient.apiKey.update({
              keyId: renaming.id,
              name,
            });
            if (result.error) {
              throw new Error(
                result.error.message ?? "Failed to rename the key",
              );
            }
            toast.success("API key renamed");
            void queryClient.invalidateQueries({ queryKey: ["apiKeys"] });
          }}
          onClose={() => setRenaming(null)}
        />
      ) : null}

      {isCreateOpen ? (
        <CreateApiKeyDialog
          projects={projects}
          onClose={() => setIsCreateOpen(false)}
        />
      ) : null}
    </section>
  );
}

/** Renames an API key or an agent wallet. */
export function RenameDialog({
  title,
  name,
  onRename,
  onClose,
}: {
  title: string;
  name: string;
  onRename: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const renameMutation = useMutation({
    mutationFn: onRename,
    onSuccess: onClose,
  });
  const form = useAppForm({
    defaultValues: { name },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: z.object({ name: nameSchema }) },
    onSubmit: async ({ value }) => {
      await renameMutation.mutateAsync(value.name.trim());
    },
  });

  return (
    <FormDialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="outline"
            disabled={renameMutation.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="rename-dialog"
            pending={renameMutation.isPending}
          >
            Save
          </Button>
        </>
      }
    >
      <form.AppForm>
        <form.Form id="rename-dialog">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label="Name"
                maxLength={MAX_KEY_NAME_LENGTH}
                required
                autoFocus
              />
            )}
          </form.AppField>
        </form.Form>
      </form.AppForm>
    </FormDialog>
  );
}
