import { Link } from "@tanstack/react-router";
import { ArrowRight, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/client/components/ui/button";
import { formatRelativeTime } from "@/client/lib/relative-time";
import { needsAttention, useAgentStatuses } from "./useAgentStatuses";

// The names people know best, for the strip's "Works with".
const FEATURED = ["Claude", "ChatGPT", "Cursor"];

/**
 * The one place outside /ai that asks someone to connect an agent: onboarding,
 * the Get Started checklist and the dashboard all show this and send people to
 * Agent setup. Its text follows the person's own connections, not the
 * workspace's.
 */
export function AgentStrip({
  hideWhenConnected = false,
  onOpen,
  onDismiss,
  className,
}: {
  /** The dashboard shows it only when no agent works or one needs attention. */
  hideWhenConnected?: boolean;
  /** Runs instead of the link, for a page that must finish something first. */
  onOpen?: () => void;
  onDismiss?: () => void;
  className?: string;
}) {
  const { query, statuses } = useAgentStatuses();
  // Wait for the real state rather than flash "Connect" at someone connected.
  if (query.isPending && query.fetchStatus !== "idle") return null;

  const attention = statuses.find(needsAttention);
  const connected = statuses.find((status) => status.status === "connected");
  const idle = statuses.find((status) => status.status === "idle");
  if (hideWhenConnected && connected && !attention) return null;

  const others = statuses.length - FEATURED.length;
  const { detail, tone, action } = attention
    ? attention.status === "expired"
      ? {
          detail: `${attention.agent.name} sign-in expired. Reconnect to keep using it.`,
          tone: "text-destructive",
          action: "Reconnect",
        }
      : {
          detail: `${attention.agent.name} didn’t connect. Try again to finish setting it up.`,
          tone: "text-destructive",
          action: "Try again",
        }
    : connected
      ? {
          detail: `${connected.agent.name} connected${
            connected.lastUsedAt
              ? ` · last used ${formatRelativeTime(connected.lastUsedAt)}`
              : ""
          }`,
          tone: "text-success",
          action: "Manage",
        }
      : idle
        ? {
            detail: `${idle.agent.name} not used recently${
              idle.lastUsedAt
                ? ` · last used ${formatRelativeTime(idle.lastUsedAt)}`
                : ""
            }`,
            tone: "text-muted-foreground",
            action: "Manage",
          }
        : {
            detail: `Works with ${FEATURED.join(", ")} and ${others} more.`,
            tone: "text-muted-foreground",
            action: "Set up agent",
          };

  const label = (
    <>
      {action}
      <ArrowRight data-icon="inline-end" />
    </>
  );
  const variant = attention || connected || idle ? "outline" : "default";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl border border-border bg-card px-4 py-3.5",
        className,
      )}
    >
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-medium">Connect your AI agent</p>
        <p role="status" className={cn("text-sm", tone)}>
          {detail}
        </p>
      </div>
      <div className="ml-auto flex items-center gap-1">
        {onOpen ? (
          <Button type="button" variant={variant} onClick={onOpen}>
            {label}
          </Button>
        ) : (
          <Button
            variant={variant}
            nativeButton={false}
            render={<Link to="/ai" />}
          >
            {label}
          </Button>
        )}
        {onDismiss ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Dismiss"
            className="text-muted-foreground"
            onClick={onDismiss}
          >
            <X />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
