import type { ReactNode } from "react";
import { OnboardingCard } from "./OnboardingCard";
import { ONBOARDING_STEPS } from "./onboardingModel";
import { WebsiteOnboardingStep } from "./WebsiteOnboardingStep";
import { BusinessOnboardingStep } from "./BusinessOnboardingStep";
import { CreditOnboardingStep } from "./CreditOnboardingStep";
import { AgentSetup } from "@/client/features/ai-mcp/AgentSetup";
import { SearchConsoleOnboardingStep } from "./SearchConsoleOnboardingStep";
import { AnalyticsOnboardingStep } from "./AnalyticsOnboardingStep";

type PostSignupOnboardingProps = {
  step: number;
  onNext: () => void;
  onBack: () => void;
  onStepChange: (step: number) => void;
  onSkip: () => void;
  /** Finishes onboarding, then goes to `href` or the default landing page. */
  onFinish: (href?: string) => void;
  isSaving: boolean;
  accountMenu: ReactNode;
  /** Prefill for the website step, from the marketing site's free check. */
  suggestedDomain?: string;
  /** Set when Stripe returns to the starting credits step. */
  credits?: "paid" | "canceled";
};

export function PostSignupOnboarding({
  step,
  onNext,
  onBack,
  onStepChange,
  onSkip,
  onFinish,
  isSaving,
  accountMenu,
  suggestedDomain,
  credits,
}: PostSignupOnboardingProps) {
  return (
    <>
      {accountMenu}
      <OnboardingCard
        step={step + 1}
        steps={[
          "Website",
          "Your business",
          "Starting credits",
          "Google Search Console",
          "Preferences",
          "Agent setup",
        ]}
        onStepChange={onStepChange}
        disabled={isSaving}
      >
        <fieldset disabled={isSaving} className="min-w-0">
          {ONBOARDING_STEPS[step] === "website" ? (
            <WebsiteOnboardingStep
              onNext={onNext}
              onSkip={onSkip}
              suggestedDomain={suggestedDomain}
            />
          ) : ONBOARDING_STEPS[step] === "business" ? (
            <BusinessOnboardingStep onNext={onNext} onBack={onBack} />
          ) : ONBOARDING_STEPS[step] === "credits" ? (
            <CreditOnboardingStep
              credits={credits}
              onNext={onNext}
              onBack={onBack}
            />
          ) : ONBOARDING_STEPS[step] === "search_console" ? (
            <SearchConsoleOnboardingStep
              onNext={onNext}
              onBack={onBack}
              onSkip={onSkip}
            />
          ) : ONBOARDING_STEPS[step] === "analytics" ? (
            <AnalyticsOnboardingStep onBack={onBack} onNext={onNext} />
          ) : (
            <AgentSetup onFinish={onFinish} onBack={onBack} />
          )}
        </fieldset>
      </OnboardingCard>
    </>
  );
}
