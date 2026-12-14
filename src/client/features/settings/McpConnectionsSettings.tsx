import { PRODUCT_NAME } from "@/shared/branding";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Unplug } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { SectionHeader } from "@/client/components/PageHeader";
import { QueryState } from "@/client/components/QueryState";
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
import { AGENT_CONNECTIONS_QUERY_KEY } from "@/client/features/agents/useAgentStatuses";
import { useOrganizations } from "@/client/features/settings/useOrganizations";
import { captureClientEvent } from "@/client/lib/posthog";
import {
  listMcpConnections,
  revokeMcpConnection,
} from "@/serverFunctions/mcp-connections";

type McpConnection = Awaited<ReturnType<typeof listMcpConnections>>[number];

export function McpConnectionsSettings() {
  const queryClient = useQueryClient();
  const [disconnecting, setDisconnecting] = useState<McpConnection | null>(
    null,
  );
  const { hasMultiple: showOrganization, organizationName } =
    useOrganizations();

  const connectionsQuery = useQuery({
    queryKey: ["mcpConnections"],
    queryFn: () => listMcpConnections(),
  });

  const disconnectMutation = useMutation({
    mutationFn: (connection: McpConnection) =>
      revokeMcpConnection({
        data: { grantId: connection.id },
      }),
    onSuccess: () => {
      captureClientEvent("mcp:connection_revoked", { kind: "oauth" });
      toast.success("Agent disconnected");
      setDisconnecting(null);
      void queryClient.invalidateQueries({ queryKey: ["mcpConnections"] });
      void queryClient.invalidateQueries({
        queryKey: AGENT_CONNECTIONS_QUERY_KEY,
      });
    },
  });

  return (
    <section className="space-y-3">
      <SectionHeader title="Connected agents" />
      <p className="text-sm">
        AI tools like ChatGPT, Claude and Cursor that you signed in to{" "}
        {PRODUCT_NAME}.
      </p>

      <QueryState
        query={connectionsQuery}
        errorFallback="We couldn't load your connected agents."
      >
        {(connections) =>
          connections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No agents connected yet.
            </p>
          ) : (
            <TableCard>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client</TableHead>
                    {showOrganization ? (
                      <TableHead>Organization</TableHead>
                    ) : null}
                    <TableHead>Connected</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {connections.map((connection) => (
                    <TableRow key={connection.id}>
                      <TableCell className="max-w-[220px] truncate font-medium">
                        {connection.clientName}
                      </TableCell>
                      {showOrganization ? (
                        <TableCell className="text-xs text-muted-foreground">
                          {organizationName(connection.organizationId) ?? "—"}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(connection.createdAt).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <RowActionsMenu
                          label={`Actions for ${connection.clientName}`}
                        >
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => setDisconnecting(connection)}
                          >
                            <Unplug />
                            Disconnect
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

      {disconnecting ? (
        <ConfirmDialog
          title={`Disconnect “${disconnecting.clientName}”?`}
          confirmLabel="Disconnect"
          destructive
          pending={disconnectMutation.isPending}
          onClose={() => setDisconnecting(null)}
          onConfirm={() => disconnectMutation.mutate(disconnecting)}
        >
          {`It will have to sign in to ${PRODUCT_NAME} again.`}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
