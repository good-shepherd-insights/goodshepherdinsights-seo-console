import type { ReactNode } from "react";
import { useAnalyzeWithSam } from "@/client/features/sam/SamInsight";
import { Monitor, Plus, Settings, Smartphone } from "lucide-react";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";
import { Button } from "@/client/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/client/components/ui/tooltip";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { devicesLabel, scheduleLabel } from "@/shared/rank-tracking";
import { formatNextCheck } from "./scheduleTime";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import {
  comparePeriodSchema,
  type ComparePeriod,
} from "@/types/schemas/rank-tracking-search";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";

const COMPARE_ITEMS: { value: ComparePeriod; label: string }[] = [
  { value: "1d", label: "vs yesterday" },
  { value: "7d", label: "vs last week" },
  { value: "30d", label: "vs last month" },
  { value: "90d", label: "vs 90 days ago" },
];

export function RankTrackingDetailHeader({
  config,
  run,
  costEstimate,
  hasBothDevices,
  activeDevice,
  onActiveDeviceChange,
  comparePeriod,
  onComparePeriodChange,
  onEdit,
  onToggleAddKeywords,
  locationSwitcher,
}: {
  config: RankTrackingConfig;
  run: { lastCheckedAt: string | null } | null | undefined;
  costEstimate: { keywordCount: number; costCredits: number } | undefined;
  hasBothDevices: boolean;
  activeDevice: "desktop" | "mobile";
  onActiveDeviceChange: (v: "desktop" | "mobile") => void;
  comparePeriod: ComparePeriod;
  onComparePeriodChange: (v: ComparePeriod) => void;
  onEdit: () => void;
  onToggleAddKeywords: () => void;
  locationSwitcher: ReactNode;
}) {
  const analyze = useAnalyzeWithSam("Rankings");
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 px-4 pt-4 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold">{config.domain}</h2>
            {locationSwitcher}
          </div>
          <p className="text-xs text-muted-foreground">
            {config.devices === "desktop" ? (
              devicesLabel(config.devices)
            ) : (
              <Tooltip>
                <TooltipTrigger
                  delay={150}
                  render={
                    <span className="cursor-help underline decoration-dotted underline-offset-2" />
                  }
                >
                  {devicesLabel(config.devices)}
                </TooltipTrigger>
                <TooltipContent>
                  Mobile results often differ from desktop. Search Console
                  averages both, so its positions may not match.
                </TooltipContent>
              </Tooltip>
            )}{" "}
            &middot; {scheduleLabel(config.scheduleInterval)}
            {config.scheduleInterval !== "manual" && config.nextCheckAt && (
              <> &middot; Next: {formatNextCheck(config.nextCheckAt)}</>
            )}
            {run?.lastCheckedAt && (
              <>
                {" "}
                &middot; Last:{" "}
                {parseDbTimestamp(run.lastCheckedAt).toLocaleDateString()}
              </>
            )}
            {/* Self-hosted has no credits, so it shows no estimate. */}
            {isHostedClientAuthMode() &&
              costEstimate &&
              costEstimate.keywordCount > 0 && (
                <> &middot; up to {costEstimate.costCredits} credits/check</>
              )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {analyze.button}
          {hasBothDevices && (
            <SegmentedToggle
              items={[
                {
                  value: "desktop" as const,
                  icon: <Monitor className="size-3.5" />,
                  label: "Desktop",
                },
                {
                  value: "mobile" as const,
                  icon: <Smartphone className="size-3.5" />,
                  label: "Mobile",
                },
              ]}
              value={activeDevice}
              onChange={onActiveDeviceChange}
            />
          )}
          <Select
            items={COMPARE_ITEMS}
            value={comparePeriod}
            onValueChange={(value) => {
              const parsed = comparePeriodSchema.safeParse(value);
              if (parsed.success) onComparePeriodChange(parsed.data);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label="Comparison period"
              title="Comparison period"
              className="text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMPARE_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="hidden h-6 w-px bg-border sm:block" />
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Settings data-icon="inline-start" />
            Configure
          </Button>
          <Button size="sm" onClick={onToggleAddKeywords}>
            <Plus data-icon="inline-start" />
            Add Keywords
          </Button>
        </div>
      </div>
      {analyze.insight ? (
        <div className="px-4 pb-3">{analyze.insight}</div>
      ) : null}
    </>
  );
}
