import { Link, useLocation } from "@tanstack/react-router";
import { isToolUIPart, type UIMessage } from "ai";
import { z } from "zod";
import { Button } from "@/client/components/ui/button";

const toolLabel = (partType: string) => {
  const name = partType
    .replace(/^tool-/, "")
    .replace(/^app_/, "")
    .replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

// The pages an analysis can open (SAM's show_analysis page enum).
const PAGES = {
  dashboard: "/p/$projectId",
  "search-performance": "/p/$projectId/search-performance",
  backlinks: "/p/$projectId/backlinks",
  audit: "/p/$projectId/audit",
  keywords: "/p/$projectId/keywords",
  saved: "/p/$projectId/saved",
  "rank-tracking": "/p/$projectId/rank-tracking",
  "ai-visibility": "/p/$projectId/ai-visibility",
  domain: "/p/$projectId/domain",
  "local-seo": "/p/$projectId/local-seo",
  "brand-lookup": "/p/$projectId/brand-lookup",
  "prompt-explorer": "/p/$projectId/prompt-explorer",
  context: "/p/$projectId/context",
  reports: "/p/$projectId/reports",
} as const;

// SAM's show_analysis input (its schema lives in SAM): the answer for one card.
const analysisSchema = z.object({
  card: z.string(),
  headline: z.string(),
  // A figure, what it is, and a short note (older answers sent plain lines).
  points: z.array(
    z.union([
      z.string(),
      z.object({
        figure: z.string(),
        lead: z.string(),
        note: z.string().optional(),
      }),
    ]),
  ),
  source: z.string().optional(),
  actions: z
    .array(
      z.object({
        label: z.string(),
        button: z.string(),
        page: z
          .custom<
            keyof typeof PAGES
          >((value) => typeof value === "string" && Object.hasOwn(PAGES, value))
          .optional(),
      }),
    )
    .default([]),
  followUps: z.array(z.string()).default([]),
});

export function AnalysisCard({
  part,
  live,
  onAsk,
  inline,
}: {
  part: UIMessage["parts"][number];
  live: boolean;
  onAsk?: (text: string) => void;
  /** Shown inside its own card: no card name, and no chat to continue. */
  inline?: boolean;
}) {
  const { pathname } = useLocation();
  const parsed = analysisSchema.safeParse("input" in part ? part.input : null);
  // Still streaming its input: the steps above already show progress.
  if (!parsed.success) return null;
  const { card, headline, points, source, actions, followUps } = parsed.data;
  // A link to the page already open goes nowhere, so SAM does that step instead.
  const here = pathname.split("/")[3] || "dashboard";
  return (
    <div className="flex flex-col gap-4">
      {inline ? null : <p className="text-muted-foreground">{card}</p>}
      <p className="m-0 max-w-[60ch] text-[17px] font-medium leading-[1.45] text-foreground">
        {headline}
      </p>
      <ul className="m-0 list-none p-0">
        {points.map((point) => {
          const finding =
            typeof point === "string" ? { figure: "", lead: point } : point;
          return (
            <li
              key={`${finding.figure} ${finding.lead}`}
              className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-3.5 py-1.5"
            >
              <span className="text-sm font-semibold whitespace-nowrap text-primary tabular-nums">
                {finding.figure}
              </span>
              <span className="max-w-[60ch] text-sm leading-[1.55] text-foreground/80">
                <span className="font-medium text-foreground">
                  {finding.lead}
                </span>
                {"note" in finding && finding.note ? ` ${finding.note}` : null}
              </span>
            </li>
          );
        })}
      </ul>
      {actions.length ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((action, index) => {
            const variant = index === 0 ? "default" : "outline";
            const className = "min-h-11 rounded-[10px] px-3.5 text-sm";
            return action.page && action.page !== here ? (
              <Button
                key={action.label}
                variant={variant}
                className={className}
                nativeButton={false}
                render={
                  <Link
                    to={PAGES[action.page]}
                    params={(prev: { projectId?: string }) => ({
                      projectId: prev.projectId ?? "",
                    })}
                  />
                }
              >
                {action.label}
              </Button>
            ) : (
              <Button
                key={action.label}
                variant={variant}
                className={className}
                disabled={live || !onAsk}
                onClick={() => onAsk?.(action.label)}
              >
                {action.label}
              </Button>
            );
          })}
        </div>
      ) : null}
      {followUps.length && !live && onAsk && !inline ? (
        <div className="flex flex-wrap gap-2">
          {followUps.map((question) => (
            <Button
              key={question}
              variant="outline"
              size="sm"
              onClick={() => onAsk(question)}
            >
              {question}
            </Button>
          ))}
        </div>
      ) : null}
      {source ? (
        <p className="m-0 border-t border-muted pt-3 text-[13px] leading-normal text-muted-foreground">
          Based on {source}.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Tools that change the project but buy nothing: their ask names the change
 * and says no credits are used. Each one's description in the app says "Uses
 * no credits".
 */
const NO_CREDIT_ASKS: Record<string, string> = {
  save_report: "Save this report?",
  save_site_audit_report: "Save this site audit report?",
  build_action_plan: "Update your action plan?",
  delete_report: "Delete this report?",
  set_report_sharing: "Change who can see this report?",
  save_report_template: "Save this report template?",
  make_block_report: "Make this report?",
  delete_report_template: "Delete this report template?",
  update_project_context: "Update your project notes?",
  save_keywords: "Save these keywords?",
  remove_saved_keywords: "Remove these saved keywords?",
  remove_rank_tracking_keywords: "Stop tracking these keywords?",
  pin_rank_tracking_keywords: "Pin these keywords?",
  update_ai_research_keywords: "Update your prompt research keywords?",
  submit_indexnow_urls: "Tell search engines these pages changed?",
  set_search_console_site: "Use this Search Console property?",
  set_google_analytics_property: "Use this Google Analytics property?",
  delete_site_audit: "Delete this site audit?",
  create_project: "Create this project?",
};

// What the go-ahead costs, in the design's words where it names them.
function approvalCost(toolName: string): string {
  if (toolName.includes("site_audit"))
    return "This runs a new audit and uses credits.";
  if (toolName.includes("rank_track")) return "Daily rank checks use credits.";
  return "This may use credits.";
}

// SAM's confirm_credits input (its schema lives in SAM).
const runAskSchema = z.object({
  plan: z.string().optional(),
  estimate: z.string().optional(),
  usesCredits: z.boolean().optional(),
});

export function ApprovalAsk({
  part,
  onApproval,
}: {
  part: UIMessage["parts"][number];
  onApproval?: (id: string, approved: boolean) => void;
}) {
  if (!isToolUIPart(part) || part.state !== "approval-requested") return null;
  const toolName = part.type.replace(/^tool-/, "");
  const noCreditAsk = NO_CREDIT_ASKS[toolName.replace(/^app_/, "")];
  // SAM's one ask for the run (confirm_credits): its plan and rough cost.
  const runAsk =
    toolName === "confirm_credits" ? runAskSchema.safeParse(part.input) : null;
  return (
    <div className="space-y-2 border-t border-border pt-3">
      {runAsk ? (
        <>
          {runAsk.success && runAsk.data.plan ? (
            <p>{runAsk.data.plan}</p>
          ) : null}
          <p className="text-muted-foreground">
            {runAsk.success && runAsk.data.usesCredits === false
              ? "No credits used."
              : runAsk.success && runAsk.data.estimate
                ? `This analysis will use credits, roughly ${runAsk.data.estimate}.`
                : "This analysis will use credits."}
          </p>
        </>
      ) : noCreditAsk ? (
        <>
          <p>{noCreditAsk}</p>
          <p className="text-muted-foreground">No credits used.</p>
        </>
      ) : (
        <>
          <p>{toolLabel(part.type)}</p>
          <p className="text-muted-foreground">{approvalCost(toolName)}</p>
        </>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={!onApproval}
          onClick={() => onApproval?.(part.approval.id, true)}
        >
          Go ahead
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!onApproval}
          onClick={() => onApproval?.(part.approval.id, false)}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
