/** The tool page a step or note links to; the client maps each to its route. */
export type ActionPlanTool =
  | "audit"
  | "local-seo"
  | "search-performance"
  | "backlinks"
  | "ai-visibility"
  | "integrations"
  | "context";

/** How a row of "Where you stand today" reads: a starting point, never a score. */
export type ActionPlanStatus = "room" | "close" | "fix" | "opportunity";

export type ActionPlanStanding = {
  key: string;
  label: string;
  status: ActionPlanStatus;
  /** Numbers to stress are wrapped in **double asterisks**. */
  text: string;
  /** The tool and date the row comes from. */
  source: string;
};

export type ActionPlanStep = {
  /** Stable across updates while the step means the same thing: done marks use it. */
  key: string;
  title: string;
  why: string;
  change: string;
  who: string;
  /** A line of specifics, such as the pages to fix. */
  detail: string | null;
  link: { tool: ActionPlanTool; label: string };
  /** The question "Have SAM…" sends. */
  ask: string;
  /** The dashboard card that shows the step working. */
  track: string;
  source: string;
  reference: { label: string; url: string } | null;
};

export type ActionPlanLater = {
  key: string;
  title: string;
  text: string;
  link: { tool: ActionPlanTool; label: string };
};

export type ActionPlanSource = { label: string; detail: string };

export type ActionPlan = {
  business: {
    name: string;
    domain: string | null;
    goals: string[];
    area: string | null;
    sells: string;
    apart: string;
    competitors: string[];
  };
  summary: string;
  standing: ActionPlanStanding[];
  steps: ActionPlanStep[];
  later: ActionPlanLater[];
  sources: ActionPlanSource[];
  contextUpdatedAt: string | null;
  fetchedAt: string;
};
