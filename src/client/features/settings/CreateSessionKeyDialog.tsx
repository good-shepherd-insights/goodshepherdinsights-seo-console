import { useMutation, useQueryClient } from "@tanstack/react-query";
import { revalidateLogic } from "@tanstack/react-form";
import { useState } from "react";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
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
import {
  localDate,
  MAX_KEY_NAME_LENGTH,
  nameSchema,
} from "@/client/features/settings/CreateApiKeyDialog";
import { useSession } from "@/lib/auth-client";
import { agentWalletApprovalMessage } from "@/shared/agent-wallets";
import { createAgentWallet } from "@/serverFunctions/agentWallets";

const ALL_PROJECTS = "all";

const sessionKeySchema = z.object({
  name: nameSchema,
  projectId: z.string(),
  expires: z
    .string()
    .refine(
      (value) => value >= localDate(1) && value <= localDate(364),
      "Pick a date within the next year",
    ),
  spendCap: z
    .string()
    .trim()
    .refine((value) => {
      const cap = Number(value);
      return value === "" || (cap > 0 && cap <= 10_000);
    }, "Enter an amount up to $10,000"),
});

/**
 * A new session key for an agent, made in this browser and approved at once.
 * The private key is shown once and never sent to us; the server knows only
 * its address, cap and end date.
 * shortcut: not an on-chain Openfort session. openfort-js 2.7.0 can't cap a
 * session in USD or revoke it, so it could drain the wallet; add it with
 * paying from the person's own wallet.
 */
export function CreateSessionKeyDialog({
  projects,
  queryKey,
  onClose,
}: {
  projects: { id: string; name: string }[];
  queryKey: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const userId = useSession().data?.user.id ?? "";
  const [privateKey, setPrivateKey] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: async (value: z.infer<typeof sessionKeySchema>) => {
      const key = generatePrivateKey();
      const account = privateKeyToAccount(key);
      const expiresAt = new Date(`${value.expires}T23:59:59`);
      await createAgentWallet({
        data: {
          name: value.name.trim(),
          address: account.address,
          projectId: value.projectId === ALL_PROJECTS ? null : value.projectId,
          expiresAt: expiresAt.toISOString(),
          spendCapUsd: value.spendCap ? Number(value.spendCap) : null,
          signature: await account.signMessage({
            message: agentWalletApprovalMessage(userId),
          }),
        },
      });
      return key;
    },
    onSuccess: (key) => {
      setPrivateKey(key);
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const form = useAppForm({
    defaultValues: {
      name: "",
      projectId: ALL_PROJECTS,
      expires: localDate(30),
      spendCap: "",
    },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: sessionKeySchema },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync(value);
    },
  });

  return (
    <Dialog
      open
      // The key is shown once, so only Done closes the reveal step.
      onOpenChange={(open) => {
        if (!open && privateKey == null) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="grid-cols-1 sm:max-w-md"
      >
        {privateKey ? (
          <>
            <DialogHeader>
              <DialogTitle>Copy the agent's session key</DialogTitle>
              <DialogDescription>
                It won't be shown again. The agent signs in with it at the REST
                API and MCP server, and it stops working on the end date or when
                you remove it.
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-2">
              <code
                className="min-w-0 flex-1 overflow-x-auto rounded bg-muted px-2.5 py-2 font-mono text-xs"
                data-ph-mask
              >
                {privateKey}
              </code>
              <CopyButton
                value={privateKey}
                successMessage="Session key copied"
                label="Copy session key"
                variant="ghost"
                size="icon-sm"
              />
            </div>
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form.AppForm>
            <form.Form className="grid gap-4">
              <DialogHeader>
                <DialogTitle>Create session key</DialogTitle>
                <DialogDescription>
                  A new key for an agent, with an end date and an optional
                  spending cap. It can't move money from your wallet.
                </DialogDescription>
              </DialogHeader>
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
                    type="date"
                    min={localDate(1)}
                    max={localDate(364)}
                    required
                  />
                )}
              </form.AppField>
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
