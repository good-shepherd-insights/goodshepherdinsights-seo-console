import { ArrowRight } from "lucide-react";
import { AgentStrip } from "@/client/features/agents/AgentStrip";
import { useAgentStatuses } from "@/client/features/agents/useAgentStatuses";
import { captureClientEvent } from "@/client/lib/posthog";
import { WizardFooter } from "@/client/features/onboarding/WizardFooter";
import { Button } from "@/client/components/ui/button";
import { PRODUCT_NAME } from "@/shared/branding";

/** Last onboarding step. Agents are added on Agent setup (/ai); this step
 *  points there and can be skipped. */
export function AgentSetup({
  onFinish,
  onBack,
}: {
  /** Finishes onboarding, then goes to `href` or the default landing page. */
  onFinish: (href?: string) => void;
  onBack: () => void;
}) {
  const { statuses } = useAgentStatuses();
  // Signed in counts here, before its first call.
  const connected = statuses.some(
    (status) => status.status === "connected" || status.status === "idle",
  );

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          Set up your agent
        </h1>
        <p className="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground">
          The most powerful way to use {PRODUCT_NAME} is through the AI agent
          you already use. Set it up once, then ask it anything.
        </p>
      </div>
      <AgentStrip
        onOpen={() => {
          captureClientEvent("onboarding:agent_setup_open");
          // Onboarding must be saved as finished first, or the app sends the
          // person back here instead of to Agent setup.
          onFinish("/ai");
        }}
      />
      <div className="mt-7 border-t border-border pt-5">
        <WizardFooter
          className="mt-0"
          onBack={onBack}
          continueAction={
            <Button
              type="button"
              variant={connected ? "default" : "ghost"}
              className={
                connected
                  ? "font-semibold"
                  : "h-8 gap-2 px-3 text-xs font-semibold"
              }
              onClick={() => onFinish()}
            >
              {connected ? (
                <>
                  Go to dashboard <ArrowRight className="size-4" />
                </>
              ) : (
                "Skip for now"
              )}
            </Button>
          }
        />
      </div>
    </div>
  );
}
