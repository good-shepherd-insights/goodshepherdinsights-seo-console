import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Plus } from "lucide-react";
import { CountryFlag } from "@/client/components/CountryFlag";
import { Button } from "@/client/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu";
import {
  formatLocationLabel,
  LOCATION_OPTIONS,
  SERP_LANGUAGE_OPTIONS,
} from "@/shared/keyword-locations";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import type { RankTrackingDetailSearch } from "@/types/schemas/rank-tracking-search";

export function marketLabel(config: {
  locationCode: number;
  locationName: string | null;
}) {
  if (config.locationName) return formatLocationLabel(config.locationName, 2);
  return (
    LOCATION_OPTIONS.find((option) => option.code === config.locationCode)
      ?.label ?? String(config.locationCode)
  );
}

function languageLabel(code: string) {
  return (
    SERP_LANGUAGE_OPTIONS.find((option) => option.code === code)?.label ?? code
  );
}

export function LocationSwitcher({
  config,
  activeConfigs,
  projectId,
  search,
  onAddLocation,
}: {
  config: RankTrackingConfig;
  activeConfigs: RankTrackingConfig[];
  projectId: string;
  search: RankTrackingDetailSearch;
  onAddLocation: () => void;
}) {
  const navigate = useNavigate();
  const domainLocations = activeConfigs.filter(
    (other) => other.domain === config.domain,
  );
  const needsLanguage = (target: RankTrackingConfig) =>
    domainLocations.some(
      (other) =>
        other.locationCode === target.locationCode &&
        other.locationName === target.locationName &&
        other.languageCode !== target.languageCode,
    );
  const currentLocationLabel = needsLanguage(config)
    ? `${marketLabel(config)} · ${languageLabel(config.languageCode)}`
    : marketLabel(config);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            title={config.locationName ?? marketLabel(config)}
            aria-label={`Location: ${currentLocationLabel}. Switch or add location`}
          />
        }
      >
        <CountryFlag locationCode={config.locationCode} />
        {currentLocationLabel}
        <ChevronDown data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {domainLocations.map((other) => {
          const subtitleParts: string[] = [];
          if (!other.locationName) subtitleParts.push("Whole country");
          if (needsLanguage(other)) {
            subtitleParts.push(languageLabel(other.languageCode));
          }
          return (
            <DropdownMenuItem
              key={other.id}
              onClick={() => {
                if (other.id === config.id) return;
                void navigate({
                  to: "/p/$projectId/rank-tracking/$configId",
                  params: { projectId, configId: other.id },
                  search: {
                    view: search.view,
                    compare: search.compare,
                    device:
                      other.devices === "both" ? search.device : undefined,
                  },
                });
              }}
            >
              <CountryFlag locationCode={other.locationCode} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{marketLabel(other)}</span>
                {subtitleParts.length > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    {subtitleParts.join(" · ")}
                  </span>
                ) : null}
              </span>
              {other.id === config.id ? (
                <Check aria-hidden className="ml-auto" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onAddLocation}>
          <Plus aria-hidden />
          Add location
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
