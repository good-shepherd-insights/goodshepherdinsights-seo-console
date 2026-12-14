import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { CopyButton } from "@/client/components/CopyButton";
import { Button } from "@/client/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/client/components/ui/card";
import {
  AGENT_CONNECTIONS_QUERY_KEY,
  needsAttention,
  usedRecently,
  useAgentStatuses,
  type AgentStatus,
} from "@/client/features/agents/useAgentStatuses";
import { formatRelativeTime } from "@/client/lib/relative-time";
import { captureClientEvent } from "@/client/lib/posthog";
import { disconnectAgent } from "@/serverFunctions/mcp-connections";
import { PRODUCT_NAME } from "@/shared/branding";
import type { Agent } from "./agentLinks";

const APP_OPENS_WITHIN_MS = 15_000;

/**
 * The one list of agents: each one's own way to add our MCP server, and where
 * it stands for the signed-in person.
 */
/** What Disconnect clears, and the name it confirms with. */
type Disconnecting = { name: string; grantIds: string[]; recordIds: string[] };

export function ConnectAgents() {
  const [opened, setOpened] = useState<{ name: string; at: number } | null>(
    null,
  );
  const [disconnecting, setDisconnecting] = useState<Disconnecting | null>(
    null,
  );
  const { statuses, others, apiKeys } = useAgentStatuses({
    // Someone is adding one now: notice when they come back signed in.
    refetchInterval: opened === null ? false : 3_000,
  });
  const queryClient = useQueryClient();
  const disconnect = useMutation({
    mutationFn: (target: Disconnecting) =>
      disconnectAgent({
        data: { grantIds: target.grantIds, recordIds: target.recordIds },
      }),
    onSuccess: () => {
      captureClientEvent("mcp:connection_revoked", { kind: "oauth" });
      toast.success("Agent disconnected");
      setDisconnecting(null);
      void queryClient.invalidateQueries({
        queryKey: AGENT_CONNECTIONS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({ queryKey: ["mcpConnections"] });
    },
  });

  const connected = statuses.filter(
    (status) => status.status === "connected",
  ).length;
  const attention = statuses.filter(needsAttention).length;
  const idle = statuses.filter((status) => status.status === "idle").length;
  const summary = [
    connected ? `${connected} connected` : null,
    idle ? `${idle} not used recently` : null,
    attention
      ? `${attention} need${attention === 1 ? "s" : ""} attention`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card size="lg">
      <CardHeader className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <CardTitle>
            <h2>Your agents</h2>
          </CardTitle>
          <CardDescription>
            Pick the one you use. Where there’s an Add button, it opens with
            everything filled in. You approve it, then sign in here. Connections
            belong to you, not the whole workspace.
          </CardDescription>
        </div>
        {summary ? (
          <span className="text-sm text-foreground/80">{summary}</span>
        ) : null}
      </CardHeader>
      <CardContent>
        <ul>
          {statuses.map((status) => (
            <AgentRow
              key={status.agent.name}
              status={status}
              openedAt={opened?.name === status.agent.name ? opened.at : null}
              onOpen={(open) =>
                setOpened(
                  open ? { name: status.agent.name, at: Date.now() } : null,
                )
              }
              onDisconnect={() =>
                setDisconnecting({
                  name: status.agent.name,
                  grantIds: status.grantIds,
                  recordIds: status.recordIds,
                })
              }
            />
          ))}
        </ul>
        {others.length ? (
          <div className="mt-6 flex flex-col gap-2">
            <h3 className="text-sm font-medium">Other connected agents</h3>
            <ul>
              {others.map((connection) => (
                <li
                  key={connection.id}
                  className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{connection.clientName}</span>
                    <UseText lastUsedAt={connection.lastUsedAt} />
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDisconnecting({
                        name: connection.clientName,
                        grantIds: [connection.id],
                        recordIds: [],
                      })
                    }
                  >
                    Disconnect
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {apiKeys.length ? (
          <div className="mt-6 flex flex-col gap-2">
            <h3 className="text-sm font-medium">Agents on an API key</h3>
            <ul>
              {apiKeys.map((key) => (
                <li
                  key={key.id}
                  className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{key.name}</span>
                    <UseText lastUsedAt={key.lastUsedAt} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
      {disconnecting ? (
        <ConfirmDialog
          title={`Disconnect ${disconnecting.name}?`}
          confirmLabel="Disconnect"
          destructive
          pending={disconnect.isPending}
          onClose={() => setDisconnecting(null)}
          onConfirm={() => disconnect.mutate(disconnecting)}
        >
          {`It will have to sign in to ${PRODUCT_NAME} again.`}
        </ConfirmDialog>
      ) : null}
    </Card>
  );
}

function AgentRow({
  status,
  openedAt,
  onOpen,
  onDisconnect,
}: {
  status: AgentStatus;
  openedAt: number | null;
  onOpen: (open: boolean) => void;
  onDisconnect: () => void;
}) {
  const { agent } = status;
  const onAdd = (next: boolean) => {
    onOpen(next);
    if (next)
      captureClientEvent("mcp:add_to_agent_click", { agent: agent.name });
  };
  // Signed in, used lately or not.
  const connected = status.status === "connected" || status.status === "idle";
  // A connected agent needs no Add button; a command can still be shown, to
  // add it on another computer.
  const showAdd = !connected || agent.kind === "command";
  // Reconnecting or trying again is the same move as adding it.
  const addLabel =
    status.status === "expired" || status.status === "disconnected"
      ? "Reconnect"
      : status.status === "failed"
        ? "Try again"
        : null;

  return (
    <li className="border-t border-border py-3.5 first:border-t-0">
      <div className="grid items-center gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_320px_300px]">
        <div className="flex min-w-0 items-center gap-3.5">
          <span
            className="inline-flex size-12 flex-none items-center justify-center overflow-hidden rounded-xl shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]"
            style={{ background: agent.logo.background }}
          >
            <img
              src={agent.logo.src}
              alt=""
              width={agent.logo.size}
              height={agent.logo.size}
            />
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{agent.name}</p>
            <p className="text-sm text-muted-foreground">{agent.note}</p>
          </div>
        </div>
        <StatusText status={status} />
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {showAdd && agent.kind === "link" ? (
            <Button
              nativeButton={false}
              render={
                <a
                  href={agent.href}
                  target={agent.href.startsWith("https") ? "_blank" : undefined}
                  rel="noreferrer"
                />
              }
              onClick={() => onAdd(true)}
            >
              {addLabel ?? `Add to ${agent.name}`}
            </Button>
          ) : null}
          {showAdd && agent.kind !== "link" ? (
            <Button
              variant={addLabel ? "default" : "outline"}
              aria-expanded={openedAt !== null}
              onClick={() => onAdd(openedAt === null)}
            >
              {openedAt !== null
                ? agent.kind === "command"
                  ? "Hide command"
                  : "Hide steps"
                : (addLabel ??
                  (agent.kind === "command" ? "Show command" : "Show steps"))}
            </Button>
          ) : null}
          {connected || status.status === "expired" ? (
            <Button
              variant="ghost"
              className="text-muted-foreground"
              onClick={onDisconnect}
            >
              Disconnect
            </Button>
          ) : null}
        </div>
      </div>
      {openedAt !== null && showAdd ? (
        // A new press starts the wait again.
        <ByHand key={openedAt} agent={agent} connected={connected} />
      ) : null}
    </li>
  );
}

/** "Connected · last used 2 hours ago", or "Not used recently" past a week. */
function UseText({ lastUsedAt }: { lastUsedAt: string | null }) {
  const recent = usedRecently(lastUsedAt);
  return (
    <span
      className={`text-[13px] ${recent ? "text-success" : "text-muted-foreground"}`}
    >
      {recent ? "Connected" : "Not used recently"}
      {" · "}
      {lastUsedAt
        ? `last used ${formatRelativeTime(lastUsedAt)}`
        : "never used"}
    </span>
  );
}

function StatusText({ status }: { status: AgentStatus }) {
  const [title, detail, tone] =
    status.status === "connected"
      ? [
          "Connected",
          status.lastUsedAt
            ? `Last used ${formatRelativeTime(status.lastUsedAt)}`
            : null,
          "text-success",
        ]
      : status.status === "idle"
        ? [
            "Not used recently",
            status.lastUsedAt
              ? `Last used ${formatRelativeTime(status.lastUsedAt)}. Signed in, but no calls in the last 7 days.`
              : "Signed in, but it hasn’t made a call yet.",
            "text-muted-foreground",
          ]
        : status.status === "disconnected"
          ? [
              "Disconnected",
              status.at
                ? `Disconnected ${formatDay(status.at)}.`
                : "Disconnected from the agent’s side.",
              "text-muted-foreground",
            ]
          : status.status === "expired"
            ? [
                "Sign-in expired",
                `${status.at ? `Expired ${formatDay(status.at)}. ` : ""}Your agent can’t reach your data until you reconnect.`,
                "text-destructive",
              ]
            : status.status === "failed"
              ? [
                  "Couldn’t connect",
                  `${status.reason ?? "Sign-in didn’t finish"}${status.at ? ` at ${formatMoment(status.at)}` : ""}.`,
                  "text-destructive",
                ]
              : ["Not connected", null, "text-muted-foreground"];
  return (
    <div role="status">
      <p className={`text-sm ${tone}`}>{title}</p>
      {detail ? (
        <p className="text-[13px] text-muted-foreground">{detail}</p>
      ) : null}
    </div>
  );
}

const formatDay = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// A time today, a day before that.
function formatMoment(ms: number) {
  const date = new Date(ms);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : formatDay(ms);
}

function ByHand({ agent, connected }: { agent: Agent; connected: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), APP_OPENS_WITHIN_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="mt-3 flex flex-col gap-2.5 rounded-lg bg-background px-4 py-3.5 text-sm">
      <p role="status" className="text-muted-foreground">
        {agent.kind === "command"
          ? connected
            ? "Run this to add it on another computer."
            : "Run this, then sign in when it asks."
          : agent.kind === "steps"
            ? "Copy this address, then:"
            : late
              ? `${agent.name} didn’t finish. Make sure it’s installed and approve the request, or add it yourself:`
              : `Waiting for you to approve it in ${agent.name}. If nothing opened, add it yourself:`}
      </p>
      {agent.kind === "steps" ? (
        <ol className="list-inside list-decimal space-y-2.5">
          {agent.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : null}
      <div className="flex flex-wrap items-center gap-2.5">
        <code className="min-w-0 flex-1 basis-64 font-mono wrap-anywhere">
          {agent.code}
        </code>
        <CopyButton
          value={agent.code}
          size="default"
          successMessage="Copied"
          onCopy={() => captureClientEvent("mcp:setup_url_copy")}
        />
        {agent.kind === "steps" ? (
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={agent.href} target="_blank" rel="noreferrer" />}
          >
            Open {agent.name}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
