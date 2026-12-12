import type { FormEvent } from "react";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { ResearchScopeSelect } from "@/client/components/ResearchScopeSelect";
import { SearchCard, SearchInput } from "@/client/components/SearchCard";
import { Field, FieldDescription } from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import {
  SuggestionChips,
  useSiteSuggestions,
} from "@/client/features/projects/contextSuggestions";
import { brandLookupCredits } from "@/shared/prices";
import type { ResearchScope } from "@/shared/researchScope";
import { BRAND_LOOKUP_MAX_INPUT_LENGTH } from "@/types/schemas/ai-search";

type Props = {
  projectId: string;
  query: string;
  onQueryChange: (next: string) => void;
  scope: ResearchScope;
  onScopeChange: (next: ResearchScope) => void;
  scopeDisabledReason: string | undefined;
  competitors: string;
  onCompetitorsChange: (next: string) => void;
  onSubmit: (event: FormEvent) => void;
  isLoading: boolean;
  validationError: { field: "query" | "competitors"; message: string } | null;
};

export function BrandLookupSearchCard({
  projectId,
  query,
  onQueryChange,
  scope,
  onScopeChange,
  scopeDisabledReason,
  competitors,
  onCompetitorsChange,
  onSubmit,
  isLoading,
  validationError,
}: Props) {
  const suggested = useSiteSuggestions(projectId);
  const entered = new Set(
    competitors.split(",").map((name) => name.trim().toLowerCase()),
  );
  const hasCompetitors = competitors.trim().length > 0;
  const queryError = validationError?.field === "query";
  const competitorsError = validationError?.field === "competitors";

  return (
    <SearchCard
      onSubmit={onSubmit}
      pending={isLoading}
      error={validationError?.message}
      errorId="brand-lookup-input-error"
      secondRow={
        <>
          <SuggestionChips
            items={[suggested.brand, suggested.domain].filter(
              (name): name is string => Boolean(name) && name !== query.trim(),
            )}
            disabled={isLoading}
            onPick={onQueryChange}
          />
          <Field>
            <Input
              placeholder="Add competitors (comma-separated)"
              value={competitors}
              onChange={(event) => onCompetitorsChange(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-label="Competitors"
              aria-invalid={competitorsError || undefined}
              aria-describedby={
                competitorsError ? "brand-lookup-input-error" : undefined
              }
            />
            <FieldDescription>
              Add up to 5 competitor brands or domains to see your Share of
              Voice.
            </FieldDescription>
            <SuggestionChips
              items={suggested.competitors.filter(
                (domain) => !entered.has(domain.toLowerCase()),
              )}
              onPick={(domain) =>
                onCompetitorsChange(
                  competitors.trim() ? `${competitors}, ${domain}` : domain,
                )
              }
            />
          </Field>
          {isHostedClientAuthMode() ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              Up to{" "}
              <span className="font-medium text-foreground">
                {brandLookupCredits(hasCompetitors)} credits
              </span>
              {hasCompetitors ? " with competitors" : null}
            </p>
          ) : null}
        </>
      }
    >
      <SearchInput
        placeholder="Enter a brand name or domain"
        aria-label="Brand name or domain"
        value={query}
        maxLength={BRAND_LOOKUP_MAX_INPUT_LENGTH}
        onChange={(event) => onQueryChange(event.target.value)}
        aria-invalid={queryError || undefined}
        aria-describedby={queryError ? "brand-lookup-input-error" : undefined}
        autoComplete="off"
        spellCheck={false}
      />

      <ResearchScopeSelect
        value={scope}
        className="w-full lg:w-40"
        onChange={onScopeChange}
        disabledReason={scopeDisabledReason}
      />
    </SearchCard>
  );
}
