import { Checkbox } from "@/client/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/client/components/ui/field";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import {
  estimateRankCheckCredits,
  pagesToDepth,
  RANK_CHECK_DURATION_COPY,
} from "@/shared/rank-tracking";
import { SERP_LANGUAGE_OPTIONS } from "@/shared/keyword-locations";
import type { SaveConfigInput } from "./useSaveConfigMutations";
import { marketLabel } from "./LocationSwitcher";

export const LANGUAGE_ITEMS = SERP_LANGUAGE_OPTIONS.map((language) => ({
  value: language.code,
  label: language.label,
}));

export const DEVICE_ITEMS: {
  value: SaveConfigInput["devices"];
  label: string;
}[] = [
  { value: "both", label: "Desktop + Mobile" },
  { value: "desktop", label: "Desktop only" },
  { value: "mobile", label: "Mobile only" },
];

export const DEPTH_ITEMS = Array.from({ length: 10 }, (_, i) => i + 1).map(
  (pages) => ({
    value: pagesToDepth(pages),
    label: `${pages} ${pages === 1 ? "page" : "pages"} (top ${pages * 10} results)`,
  }),
);

export function CopyKeywordsField({
  id,
  checked,
  onCheckedChange,
  keywordCount,
  sourceConfig,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  keywordCount: number;
  sourceConfig: RankTrackingConfig;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} checked={checked} onCheckedChange={onCheckedChange} />
      <FieldContent>
        <FieldLabel htmlFor={id}>
          Copy {keywordCount} {keywordCount === 1 ? "keyword" : "keywords"} from{" "}
          {marketLabel(sourceConfig)}
        </FieldLabel>
        <FieldDescription>
          Keep the same keywords and pins, with local search volumes for this
          location.
        </FieldDescription>
      </FieldContent>
    </Field>
  );
}

export function CostEstimate({
  devices,
  serpDepth,
  schedule,
  keywordCount,
}: Pick<SaveConfigInput, "devices" | "serpDepth" | "schedule"> & {
  keywordCount?: number;
}) {
  const { costCredits: costPerKeyword } = estimateRankCheckCredits(
    ["plain keyword"],
    devices,
    serpDepth,
  );
  const checksPerMonth =
    schedule === "daily" ? 30 : schedule === "weekly" ? 4 : 1;
  const copiedCost = keywordCount
    ? estimateRankCheckCredits(
        Array<string>(keywordCount).fill("plain keyword"),
        devices,
        serpDepth,
      ).costCredits
    : null;
  const keywordsLabel = keywordCount
    ? `${keywordCount} ${keywordCount === 1 ? "keyword" : "keywords"}`
    : "50 keywords";
  // Self-hosted has no credits, so it shows no estimate.
  const hosted = isHostedClientAuthMode();
  return (
    <div className="space-y-0.5 rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">
      {hosted && (
        <div>
          <span className="font-mono font-semibold text-foreground">
            up to {copiedCost ?? costPerKeyword} credits
          </span>{" "}
          {copiedCost !== null
            ? `for ${keywordsLabel} per check`
            : "per keyword per check"}
        </div>
      )}
      <div>{RANK_CHECK_DURATION_COPY}</div>
      {hosted && schedule !== "manual" && (
        <div>
          {keywordsLabel} would cost up to{" "}
          <span className="font-mono font-semibold text-foreground">
            {(copiedCost ?? costPerKeyword * 50) * checksPerMonth} credits
          </span>
          /month
        </div>
      )}
    </div>
  );
}

export function LockedMarket({
  config,
  onAddLocation,
}: {
  config: RankTrackingConfig;
  onAddLocation?: () => void;
}) {
  const language =
    SERP_LANGUAGE_OPTIONS.find((option) => option.code === config.languageCode)
      ?.label ?? config.languageCode;
  return (
    <Field>
      <FieldLabel>Location &amp; language</FieldLabel>
      <div className="rounded-lg bg-muted px-3 py-2.5 text-sm">
        {marketLabel(config)}
        {config.locationName ? null : " (whole country)"} &middot; {language}
      </div>
      {onAddLocation ? (
        <FieldDescription>
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={onAddLocation}
          >
            Add a new location
          </button>{" "}
          to track somewhere else.
        </FieldDescription>
      ) : null}
    </Field>
  );
}
