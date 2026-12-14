import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { revalidateLogic } from "@tanstack/react-form";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { FormDialog } from "@/client/components/FormDialog";
import { SectionHeader } from "@/client/components/PageHeader";
import { QueryState } from "@/client/components/QueryState";
import { RowActionsMenu } from "@/client/components/RowActionsMenu";
import { useAppForm } from "@/client/components/form/useAppForm";
import { Button } from "@/client/components/ui/button";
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
import { RenameDialog } from "@/client/features/settings/ApiKeySettings";
import {
  localDate,
  MAX_KEY_NAME_LENGTH,
  nameSchema,
} from "@/client/features/settings/CreateApiKeyDialog";
import { projectsQueryOptions } from "@/client/features/projects/projectQueries";
import { CreateSessionKeyDialog } from "@/client/features/settings/CreateSessionKeyDialog";
import { CopyButton } from "@/client/components/CopyButton";
import { useSession } from "@/lib/auth-client";
import { agentWalletApprovalMessage } from "@/shared/agent-wallets";
import {
  createAgentWallet,
  listAgentWallets,
  removeAgentWallet,
  renameAgentWallet,
} from "@/serverFunctions/agentWallets";

type AgentWallet = Awaited<ReturnType<typeof listAgentWallets>>[number];

const QUERY_KEY = ["agentWallets"];
const ALL_PROJECTS = "all";

const usd = (value: number) =>
  value.toLocaleString(undefined, { style: "currency", currency: "USD" });

export function AgentWalletSettings() {
  const queryClient = useQueryClient();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSessionKeyOpen, setIsSessionKeyOpen] = useState(false);
  const [removing, setRemoving] = useState<AgentWallet | null>(null);
  const [renaming, setRenaming] = useState<AgentWallet | null>(null);
  const projects = useQuery(projectsQueryOptions()).data ?? [];
  const projectName = (projectId: string) =>
    projects.find((project) => project.id === projectId)?.name ?? projectId;

  const walletsQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listAgentWallets(),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeAgentWallet({ data: { id } }),
    onSuccess: () => {
      toast.success("Agent wallet removed");
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });

  return (
    <section className="space-y-3">
      <SectionHeader title="Agent wallets" />
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-sm">
            Let an agent sign in with its own wallet instead of a pasted key
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            The agent signs each request, so no key is ever sent. Its calls use
            your plan's credits. A spending cap stops its data lookups, audits
            and rank checks once they reach it; research and SAM bill as usual.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" onClick={() => setIsSessionKeyOpen(true)}>
            Create session key
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsAddOpen(true)}
          >
            Add agent wallet
          </Button>
        </div>
      </div>

      <QueryState
        query={walletsQuery}
        errorFallback="We couldn't load your agent wallets."
      >
        {(wallets) =>
          wallets.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No agent wallets yet.
            </p>
          ) : (
            <TableCard>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Wallet</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead>Spent</TableHead>
                    <TableHead>Last used</TableHead>
                    <TableHead>Ends</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {wallets.map((wallet) => (
                    <TableRow key={wallet.id}>
                      <TableCell className="max-w-[220px] truncate font-medium">
                        {wallet.name}
                      </TableCell>
                      <TableCell
                        className="font-mono text-xs text-muted-foreground"
                        title={wallet.address}
                      >
                        {wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}
                      </TableCell>
                      <TableCell className="max-w-[160px] truncate text-xs text-muted-foreground">
                        {wallet.projectId
                          ? projectName(wallet.projectId)
                          : "All projects"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {usd(wallet.spentUsd)}
                        {wallet.spendCapUsd == null
                          ? ""
                          : ` of ${usd(wallet.spendCapUsd)}`}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {wallet.lastUsedAt
                          ? new Date(wallet.lastUsedAt).toLocaleDateString()
                          : "Never"}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {wallet.expiresAt
                          ? new Date(wallet.expiresAt).toLocaleDateString()
                          : "Never"}
                      </TableCell>
                      <TableCell>
                        <RowActionsMenu label={`Actions for ${wallet.name}`}>
                          <DropdownMenuItem onClick={() => setRenaming(wallet)}>
                            <Pencil />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setRemoving(wallet)}
                          >
                            <Trash2 />
                            Remove wallet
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

      {removing ? (
        <ConfirmDialog
          title={`Remove “${removing.name}”?`}
          confirmLabel="Remove wallet"
          destructive
          pending={removeMutation.isPending}
          onClose={() => setRemoving(null)}
          onConfirm={() => removeMutation.mutate(removing.id)}
        >
          The agent can't sign in with it anymore.
        </ConfirmDialog>
      ) : null}

      {renaming ? (
        <RenameDialog
          title="Rename agent wallet"
          name={renaming.name}
          onRename={async (name) => {
            await renameAgentWallet({ data: { id: renaming.id, name } });
            toast.success("Agent wallet renamed");
            void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
          }}
          onClose={() => setRenaming(null)}
        />
      ) : null}

      {isSessionKeyOpen ? (
        <CreateSessionKeyDialog
          projects={projects}
          queryKey={QUERY_KEY}
          onClose={() => setIsSessionKeyOpen(false)}
        />
      ) : null}

      {isAddOpen ? (
        <AddAgentWalletDialog
          projects={projects}
          onClose={() => setIsAddOpen(false)}
        />
      ) : null}
    </section>
  );
}

const addWalletSchema = z.object({
  name: nameSchema,
  address: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{40}$/, "Enter the agent's 0x wallet address"),
  projectId: z.string(),
  expires: z
    .string()
    .refine(
      (value) =>
        value === "" || (value >= localDate(1) && value <= localDate(364)),
      "Pick a date within the next year",
    ),
  signature: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]+$/, "Paste the 0x signature the agent returned"),
  spendCap: z
    .string()
    .trim()
    .refine((value) => {
      const cap = Number(value);
      return value === "" || (cap > 0 && cap <= 10_000);
    }, "Enter an amount up to $10,000"),
});

function AddAgentWalletDialog({
  projects,
  onClose,
}: {
  projects: { id: string; name: string }[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const userId = useSession().data?.user.id ?? "";
  const message = agentWalletApprovalMessage(userId);
  const addMutation = useMutation({
    mutationFn: (value: z.infer<typeof addWalletSchema>) =>
      createAgentWallet({
        data: {
          name: value.name.trim(),
          address: value.address.trim(),
          projectId: value.projectId === ALL_PROJECTS ? null : value.projectId,
          expiresAt: value.expires
            ? new Date(`${value.expires}T23:59:59`).toISOString()
            : null,
          spendCapUsd: value.spendCap ? Number(value.spendCap) : null,
          signature: value.signature.trim(),
        },
      }),
    onSuccess: () => {
      toast.success("Agent wallet added");
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      onClose();
    },
  });
  const form = useAppForm({
    defaultValues: {
      name: "",
      address: "",
      projectId: ALL_PROJECTS,
      expires: "",
      spendCap: "",
      signature: "",
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: addWalletSchema },
    onSubmit: async ({ value }) => {
      await addMutation.mutateAsync(value);
    },
  });

  return (
    <FormDialog
      title="Add agent wallet"
      onClose={onClose}
      actions={
        <>
          <Button
            variant="outline"
            disabled={addMutation.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="add-agent-wallet"
            pending={addMutation.isPending}
          >
            Add
          </Button>
        </>
      }
    >
      <form.AppForm>
        <form.Form id="add-agent-wallet" className="grid gap-4">
          <form.AppField name="name">
            {(field) => (
              <field.TextField
                label="Name"
                placeholder="Hermes on the build server"
                maxLength={MAX_KEY_NAME_LENGTH}
                required
                autoFocus
              />
            )}
          </form.AppField>
          <form.AppField name="address">
            {(field) => (
              <field.TextField
                label="Wallet address"
                description="The address the agent signs with."
                placeholder="0x…"
                required
              />
            )}
          </form.AppField>
          <div className="grid gap-1.5">
            <p className="text-sm">
              Ask the agent to sign this message with that wallet
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded bg-muted px-2.5 py-2 font-mono text-xs">
                {message}
              </code>
              <CopyButton
                value={message}
                successMessage="Message copied"
                label="Copy message"
                variant="ghost"
                size="icon-sm"
              />
            </div>
          </div>
          <form.AppField name="signature">
            {(field) => (
              <field.TextField
                label="Signature"
                description="Proves the wallet is the agent's, so nobody can add a wallet they don't control."
                placeholder="0x…"
                required
              />
            )}
          </form.AppField>
          <form.AppField name="projectId">
            {(field) => (
              <field.SelectField
                label="Project"
                description="An agent for one project can't open the others."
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
          <form.AppField name="spendCap">
            {(field) => (
              <field.TextField
                label="Spending cap (USD)"
                description="Leave empty for no cap."
                inputMode="decimal"
              />
            )}
          </form.AppField>
          <form.AppField name="expires">
            {(field) => (
              <field.TextField
                label="Ends"
                description="Leave empty to keep it until you remove it."
                type="date"
                min={localDate(1)}
                max={localDate(364)}
              />
            )}
          </form.AppField>
        </form.Form>
      </form.AppForm>
    </FormDialog>
  );
}
