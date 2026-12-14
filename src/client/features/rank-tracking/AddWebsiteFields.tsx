import { useId, useState, type ReactNode } from "react";
import { cn } from "cn";
import {
  Check,
  ChevronRight,
  MapPin,
  Monitor,
  Plus,
  Smartphone,
} from "lucide-react";
import { CountryCombobox } from "@/client/components/CountryCombobox";
import { SerpLocationCombobox } from "@/client/components/SerpLocationCombobox";
import { usePrewarmSerpLocations } from "@/client/components/usePrewarmSerpLocations";
import { Button } from "@/client/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/client/components/ui/collapsible";
import { FieldError } from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/client/components/ui/toggle-group";
import { getIsoCountryCode, LOCATIONS } from "@/shared/keyword-locations";
import { MAX_TRACKED_KEYWORD_LENGTH } from "@/shared/rank-tracking";
import type { SaveConfigInput } from "./useSaveConfigMutations";

export type Level = "country" | "state" | "county" | "city";

const LEVELS: { value: Level; label: string; types: readonly string[] }[] = [
  { value: "country", label: "Country", types: [] },
  { value: "state", label: "State", types: ["State", "Region"] },
  { value: "county", label: "County", types: ["County"] },
  { value: "city", label: "City", types: ["City", "Municipality"] },
];

const DEPTHS = [10, 20, 40, 100];

// Grows a short control's tap area to 44px without changing its look.
const TAP = "relative after:absolute after:inset-x-0 after:-inset-y-1";
export const LINK =
  "relative cursor-pointer text-[13px] underline underline-offset-4 opacity-85 hover:opacity-100 after:absolute after:-inset-x-2 after:-inset-y-3";
export const FROM = "text-[13px] text-success";
export const LABEL = "text-sm text-muted-foreground";
const PICKED = "border-primary bg-primary/12";

/** Moves focus into a field that replaces the button just pressed. */
const focusSoon = (id: string) =>
  requestAnimationFrame(() => document.getElementById(id)?.focus());

/** A one-choice segmented control; a press on the chosen item keeps it. */
function Segmented<T extends string>({
  labelledBy,
  items,
  value,
  onChange,
}: {
  labelledBy: string;
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ToggleGroup
      aria-labelledby={labelledBy}
      spacing={0.5}
      value={[value]}
      onValueChange={(next) => {
        const picked = items.find((item) => item.value === next[0]);
        if (picked) onChange(picked.value);
      }}
      className="grid w-full grid-cols-4 rounded-lg border bg-background p-[3px]"
    >
      {items.map((item) => (
        <ToggleGroupItem
          key={item.value}
          value={item.value}
          className={cn(
            TAP,
            "h-9 text-[13px] text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-input",
          )}
        >
          {item.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Searches near: area size, then the place, typed to search. */
export function PlaceField({
  level,
  locationCode,
  locationName,
  fromBusiness,
  error,
  onLevelChange,
  onCountryChange,
  onLocationNameChange,
}: {
  level: Level;
  locationCode: number;
  locationName: string | undefined;
  /** The place is still the business area the form started with. */
  fromBusiness: boolean;
  error: string | null;
  onLevelChange: (level: Level) => void;
  onCountryChange: (locationCode: number) => void;
  onLocationNameChange: (locationName: string | undefined) => void;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const countryCode = getIsoCountryCode(locationCode);
  const searching = editing || (level !== "country" && !locationName);
  usePrewarmSerpLocations(countryCode, searching && level !== "country");

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className={LABEL}>
        Searches near
      </span>
      <Segmented
        labelledBy={`${id}-label`}
        items={LEVELS}
        value={level}
        onChange={(next) => {
          onLevelChange(next);
          setEditing(next !== "country");
        }}
      />
      {searching ? (
        <>
          <label htmlFor={`${id}-place`} className="sr-only">
            {level === "country" ? "Country" : `Search a ${level}`}
          </label>
          {level === "country" ? (
            <CountryCombobox
              id={`${id}-place`}
              value={locationCode}
              onChange={(code) => {
                onCountryChange(code);
                setEditing(false);
              }}
            />
          ) : (
            <SerpLocationCombobox
              id={`${id}-place`}
              countryCode={countryCode}
              types={LEVELS.find((item) => item.value === level)?.types}
              value={locationName}
              placeholder={`Search a ${level}`}
              invalid={Boolean(error)}
              onChange={(name) => {
                onLocationNameChange(name);
                if (name) setEditing(false);
              }}
            />
          )}
        </>
      ) : (
        <div className="flex min-h-11 items-center gap-2 rounded-lg border border-input bg-input/30 px-3">
          <MapPin aria-hidden className="size-4 text-muted-foreground" />
          <span className="flex-1 truncate font-medium">
            {level === "country"
              ? LOCATIONS[locationCode]
              : locationName?.split(",")[0]}
          </span>
          <button
            type="button"
            className={LINK}
            aria-label={`Change ${level}`}
            onClick={() => {
              setEditing(true);
              focusSoon(`${id}-place`);
            }}
          >
            Change
          </button>
        </div>
      )}
      {error ? (
        <FieldError>{error}</FieldError>
      ) : fromBusiness && !searching ? (
        <span className={FROM}>Your business area, from project context</span>
      ) : null}
    </div>
  );
}

/** Keyword chips that only toggle, plus a box to add more. */
export function KeywordPicker({
  chips,
  picked,
  suggested,
  error,
  onChipsChange,
  onPickedChange,
}: {
  chips: string[];
  picked: string[];
  /** Some chips came from the project. */
  suggested: boolean;
  error: string | null;
  onChipsChange: (chips: string[]) => void;
  onPickedChange: (picked: string[]) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = () => {
    const keyword = draft.trim();
    if (!keyword) return;
    if (!chips.includes(keyword)) onChipsChange([...chips, keyword]);
    if (!picked.includes(keyword)) onPickedChange([...picked, keyword]);
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className={cn(LABEL, "flex items-baseline justify-between")}>
        <span id={`${id}-label`}>Keywords</span>
        <span className="text-[13px]">{picked.length} picked</span>
      </div>
      {chips.length ? (
        <ul aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2">
          {chips.map((keyword) => {
            const on = picked.includes(keyword);
            return (
              <li key={keyword}>
                <Button
                  type="button"
                  variant="outline"
                  aria-pressed={on}
                  className={cn(
                    TAP,
                    "h-9 px-3 text-[13px]",
                    on ? PICKED : "text-muted-foreground",
                  )}
                  onClick={() =>
                    onPickedChange(
                      on
                        ? picked.filter((item) => item !== keyword)
                        : [...picked, keyword],
                    )
                  }
                >
                  {on ? <Check aria-hidden /> : null}
                  {keyword}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="mt-1.5 flex gap-2">
        <Input
          aria-label="Add your own keyword"
          placeholder="Add your own keyword"
          className="h-11 flex-1"
          maxLength={MAX_TRACKED_KEYWORD_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            add();
          }}
        />
        <Button type="button" variant="outline" className="h-11" onClick={add}>
          <Plus data-icon="inline-start" />
          Add
        </Button>
      </div>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : suggested ? (
        <span className={FROM}>Suggested from your project topics</span>
      ) : null}
    </div>
  );
}

const DEVICE_TILES = [
  { device: "desktop", label: "Desktop", Icon: Monitor },
  { device: "mobile", label: "Mobile", Icon: Smartphone },
] as const;

/** Desktop, mobile or both; the last one on stays on. */
export function DeviceTiles({
  value,
  onChange,
}: {
  value: SaveConfigInput["devices"];
  onChange: (value: SaveConfigInput["devices"]) => void;
}) {
  const id = useId();
  const on = { desktop: value !== "mobile", mobile: value !== "desktop" };
  const toggle = (device: "desktop" | "mobile") => {
    const next = { ...on, [device]: !on[device] };
    if (next.desktop && next.mobile) onChange("both");
    else if (next.desktop) onChange("desktop");
    else if (next.mobile) onChange("mobile");
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className={LABEL}>
        Devices
      </span>
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        className="grid grid-cols-2 gap-2"
      >
        {DEVICE_TILES.map(({ device, label, Icon }) => (
          <button
            key={device}
            type="button"
            aria-pressed={on[device]}
            onClick={() => toggle(device)}
            className={cn(
              "relative flex h-16 cursor-pointer items-center gap-3 rounded-lg border border-input bg-input/30 px-3.5 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              on[device] && PICKED,
            )}
          >
            {on[device] ? (
              <span className="absolute top-2 right-2 grid size-[18px] place-items-center rounded-full bg-primary text-primary-foreground">
                <Check aria-hidden className="size-3" />
              </span>
            ) : null}
            <Icon
              aria-hidden
              className={cn(
                "size-6",
                on[device] ? "text-primary" : "text-muted-foreground",
              )}
            />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Results to check, language and schedule, closed under one line. */
export function MoreOptions({
  serpDepth,
  onSerpDepthChange,
  language,
  languageFromProject,
  languageField,
}: {
  serpDepth: number;
  onSerpDepthChange: (serpDepth: number) => void;
  language: string;
  languageFromProject: boolean;
  /** The language picker, shown after Change. */
  languageField: ReactNode;
}) {
  const id = useId();
  const [editLanguage, setEditLanguage] = useState(false);
  return (
    <Collapsible className="flex flex-col gap-3.5 border-t pt-4">
      <CollapsibleTrigger className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-1.5 font-medium">
          <ChevronRight
            aria-hidden
            className="size-4 transition-transform group-data-panel-open:rotate-90"
          />
          More options
        </span>
        <span className="text-[13px] text-muted-foreground group-data-panel-open:hidden">
          Top {serpDepth} results · {language} · checks when you ask
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <span id={`${id}-depth`} className={LABEL}>
            Results to check
          </span>
          <Segmented
            labelledBy={`${id}-depth`}
            items={DEPTHS.map((depth) => ({
              value: String(depth),
              label: `Top ${depth}`,
            }))}
            value={String(serpDepth)}
            onChange={(next) => onSerpDepthChange(Number(next))}
          />
        </div>
        {editLanguage ? (
          languageField
        ) : (
          <div className="flex items-center justify-between text-[13px] text-muted-foreground">
            <span>Language</span>
            <span>
              <span className="text-foreground">{language}</span>
              {languageFromProject ? ", from your project" : null} ·{" "}
              <button
                type="button"
                className={LINK}
                aria-label="Change language"
                onClick={() => setEditLanguage(true)}
              >
                Change
              </button>
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-[13px] text-muted-foreground">
          <span>When it checks</span>
          <span className="text-foreground">Only when you press Check now</span>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
