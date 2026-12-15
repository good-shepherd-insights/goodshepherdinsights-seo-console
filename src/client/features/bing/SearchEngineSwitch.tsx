import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/client/components/ui/toggle-group";
import type { SearchEngine } from "@/types/schemas/search-performance";

const ENGINES: Array<[SearchEngine, string]> = [
  ["google", "Google"],
  ["bing", "Bing"],
  ["both", "Both"],
];

/** Picks which search engine Search Performance shows. */
export function SearchEngineSwitch({
  value,
  onChange,
}: {
  value: SearchEngine;
  onChange: (engine: SearchEngine) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Search engine"
      spacing={0.5}
      value={[value]}
      onValueChange={(next) => {
        // A press on the active item empties the group. Keep one item on.
        const picked = ENGINES.find(([engine]) => engine === next[0]);
        if (picked) onChange(picked[0]);
      }}
      className="w-fit rounded-lg border border-border bg-muted p-0.5"
    >
      {ENGINES.map(([engine, label]) => (
        <ToggleGroupItem
          key={engine}
          value={engine}
          className="px-4 text-muted-foreground aria-pressed:bg-primary/15 aria-pressed:text-primary"
        >
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
