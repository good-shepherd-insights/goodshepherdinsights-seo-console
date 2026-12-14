import type { ReactElement } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "cn";
import { EmptyState } from "@/client/components/EmptyState";
import { Button, buttonVariants } from "@/client/components/ui/button";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";

// Shared building blocks for the dashboard cards.
export const moreDetailsClass = cn(
  buttonVariants({ variant: "link", size: "sm" }),
  "px-0",
);

/** A card's link to its tool: an arrow icon, named by its aria-label and title. */
export const openToolClass = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "size-11 text-foreground/80 [&_svg:not([class*='size-'])]:size-[18px]",
);

/** Supporting text beside a card title. */
/** "sc-domain:example.com" → "example.com"; "https://example.com/blog/" → "example.com/blog". */
export function gscPropertyLabel(siteUrl: string) {
  return siteUrl
    .replace(/^sc-domain:/, "")
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
}

export const cardMetaClass = "text-sm font-normal text-muted-foreground";

/** Card tables share the title's edges, and their rows aren't clickable. */
export const cardTableClass =
  "[&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_tr]:hover:bg-transparent";

export function formatDay(timestamp: string): string {
  const ms = parseDbTimestamp(timestamp).getTime();
  if (Number.isNaN(ms)) return timestamp;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/** A stored run's date with its year, e.g. "Nov 21, 2026". */
export function formatRunDay(timestamp: string): string {
  const date = parseDbTimestamp(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** A stored run's date and time, e.g. "Nov 23, 2026, 3:04 PM". */
export function formatRunTime(timestamp: string): string {
  const date = parseDbTimestamp(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The line under a card's title: when its tool last ran, and on what. */
export function LastRunLine({
  parts,
}: {
  parts: (string | null | undefined)[];
}) {
  return (
    <p className="-mt-2 mb-3 text-sm text-muted-foreground">
      {parts.filter(Boolean).join(" · ")}
    </p>
  );
}

/** A card whose tool has never run here: says so and links to the tool. */
export function ToolNotRun({
  icon,
  tool,
  description,
  link,
}: {
  icon: LucideIcon;
  tool: string;
  description: string;
  /** The tool's page, as a router `Link` element. */
  link: ReactElement;
}) {
  return (
    <EmptyState
      variant="plain"
      icon={icon}
      title={`${tool} hasn't been run yet`}
      description={description}
      action={
        <Button variant="outline" nativeButton={false} render={link}>
          Open {tool}
        </Button>
      }
    />
  );
}
