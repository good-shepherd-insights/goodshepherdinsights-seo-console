import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Search } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/client/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/client/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/client/components/ui/popover";
import { Spinner } from "@/client/components/ui/spinner";
import { useKeywordArea } from "@/client/features/keywords/hooks/useKeywordArea";
import {
  listSerpAreas,
  searchSerpLocations,
} from "@/serverFunctions/serp-locations";
import {
  formatLocationLabel,
  getIsoCountryCode,
  LOCATIONS,
} from "@/shared/keyword-locations";

type Props = {
  projectId: string;
  locationCode: number;
  /** A location name inside the country; empty means the whole country. */
  value: string | undefined;
  onChange: (locationName: string | undefined) => void;
};

type Row = { name: string; type: string; value: string | undefined };

/** "Anne Arundel County,Maryland,United States" → "Anne Arundel County, Maryland". */
export const areaLabel = (locationName: string) =>
  formatLocationLabel(locationName, locationName.split(",").length - 1);

/** The US state a location sits in: "Annapolis,Maryland,United States" → "Maryland,United States". */
const stateOf = (locationName: string) => {
  const parts = locationName.split(",");
  return parts.length >= 2 ? parts.slice(-2).join(",") : null;
};

/**
 * Where search volume comes from: the whole country, a state, or a county or
 * city inside it. In the US it browses state by state; elsewhere it searches
 * the country's areas. Lists are free to load and load only when opened.
 */
export function KeywordAreaField({
  projectId,
  locationCode,
  value,
  onChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  // The state the picker is showing the counties and cities of.
  const [within, setWithin] = useState<string | null>(null);
  const countryCode = getIsoCountryCode(locationCode);
  const us = countryCode === "us";
  const country = LOCATIONS[locationCode] ?? "the country";
  const businessState = useKeywordArea(projectId).data?.businessState ?? null;
  const query = find.trim();

  const states = useQuery({
    queryKey: ["serpAreas", countryCode, null],
    queryFn: () => listSerpAreas({ data: { countryCode } }),
    enabled: open && us,
    staleTime: Infinity,
  });
  const inside = useQuery({
    queryKey: ["serpAreas", countryCode, within],
    queryFn: () =>
      listSerpAreas({ data: { countryCode, within: within ?? undefined } }),
    enabled: open && us && within !== null,
    staleTime: Infinity,
  });
  const searchAll = open && within === null && query.length > 1;
  const matches = useQuery({
    queryKey: ["serpLocations", countryCode, query],
    queryFn: () => searchSerpLocations({ data: { query, countryCode } }),
    enabled: searchAll,
    staleTime: 5 * 60 * 1000,
  });

  const fits = (name: string) =>
    !query || name.toLowerCase().includes(query.toLowerCase());
  const pick = (next: Row["value"], keepOpen = false) => {
    onChange(next);
    setFind("");
    if (keepOpen && next) setWithin(next);
    else setOpen(false);
  };
  const whole: Row = {
    name: `All of ${country}`,
    type: "Whole country",
    value: undefined,
  };

  const groups: { name: string; rows: Row[] }[] =
    within === null
      ? [
          { name: "Whole country", rows: fits(whole.name) ? [whole] : [] },
          {
            name: "States",
            rows: (states.data ?? [])
              .filter((state) => fits(state.locationName.split(",")[0]))
              .map((state) => ({
                name: areaLabel(state.locationName),
                type:
                  state.locationName === businessState
                    ? "State · your business"
                    : "State",
                value: state.locationName,
              })),
          },
          {
            name: us ? "Counties and cities" : "Areas",
            rows: searchAll
              ? (matches.data ?? [])
                  .filter((match) => match.locationType !== "State")
                  .slice(0, 40)
                  .map((match) => ({
                    name: areaLabel(match.locationName),
                    type: match.locationType,
                    value: match.locationName,
                  }))
              : [],
          },
        ]
      : [
          {
            name: "Wider",
            rows: [
              whole,
              {
                name: `All of ${areaLabel(within)}`,
                type: "State",
                value: within,
              },
            ].filter((row) => fits(row.name)),
          },
          ...(["County", "City"] as const).map((type) => ({
            name: `${type === "County" ? "Counties" : "Cities"} in ${areaLabel(within)}`,
            rows: (inside.data ?? [])
              .filter(
                (area) =>
                  (type === "County"
                    ? area.locationType === "County"
                    : area.locationType !== "County") &&
                  fits(area.locationName.split(",")[0]),
              )
              .map((area) => ({
                name: area.locationName.split(",")[0],
                type: area.locationType,
                value: area.locationName,
              })),
          })),
        ];
  const shown = groups.filter((group) => group.rows.length);
  const loading =
    (us && (within === null ? states.isPending : inside.isPending)) ||
    (searchAll && matches.isFetching);
  const failed = states.isError || inside.isError || matches.isError;
  const crumbs = [
    { name: country, go: () => setWithin(null) },
    ...(within
      ? [{ name: areaLabel(within), go: () => setWithin(within) }]
      : []),
  ];
  const label = value ? areaLabel(value) : `All of ${country}`;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setFind("");
        // Opens on the state of the current area.
        if (next) setWithin(us && value ? stateOf(value) : null);
      }}
    >
      <PopoverTrigger
        render={<Button variant="outline" className="min-w-0 font-normal" />}
        aria-label={`Area: ${value ? areaLabel(value) : "whole country"}`}
        title="Where the search volume comes from"
      >
        <MapPin />
        <span className="max-w-48 truncate">{label}</span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(380px,calc(100vw-2rem))] gap-2 p-2"
      >
        {us ? (
          <nav
            aria-label="Area"
            className="flex flex-wrap items-center gap-1 px-1 text-sm"
          >
            {crumbs.map((crumb, index) => {
              const current = index === crumbs.length - 1;
              return (
                <span key={crumb.name} className="flex items-center gap-1">
                  {index > 0 ? (
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 text-muted-foreground"
                    />
                  ) : null}
                  <button
                    type="button"
                    aria-current={current ? "location" : undefined}
                    className={cn(
                      "min-h-9 cursor-pointer rounded px-1",
                      current
                        ? "font-medium"
                        : "text-muted-foreground underline underline-offset-4 hover:text-foreground",
                    )}
                    onClick={crumb.go}
                  >
                    {crumb.name}
                  </button>
                </span>
              );
            })}
          </nav>
        ) : null}
        <InputGroup>
          <InputGroupAddon>
            {loading ? <Spinner /> : <Search />}
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search areas"
            placeholder={
              within
                ? `Search counties and cities in ${areaLabel(within)}`
                : us
                  ? "Search a state, county or city"
                  : "Search a city or region"
            }
            value={find}
            onChange={(event) => setFind(event.target.value)}
          />
        </InputGroup>
        <div className="max-h-80 overflow-y-auto">
          {shown.map((group) => (
            <div key={group.name} className="py-1">
              <div className="px-2 py-1 text-[13px] text-muted-foreground">
                {group.name}
              </div>
              {group.rows.map((row) => {
                const on = row.value === value;
                return (
                  <button
                    key={row.value ?? "whole"}
                    type="button"
                    aria-pressed={on}
                    className={cn(
                      "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-left hover:bg-muted",
                      on && "bg-muted",
                    )}
                    onClick={() =>
                      pick(
                        row.value,
                        within === null && row.type.startsWith("State"),
                      )
                    }
                  >
                    <span className="min-w-0 flex-auto truncate">
                      {row.name}
                    </span>
                    <span className="flex-none text-[13px] text-muted-foreground">
                      {row.type}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {!loading && !shown.length ? (
            <p role="status" className="px-2 py-3 text-muted-foreground">
              {failed
                ? "Couldn’t load areas. Try again."
                : query
                  ? `No areas match “${query}”`
                  : "Type a city or region"}
            </p>
          ) : null}
        </div>
        <p className="border-t px-1 pt-2 text-[13px] text-muted-foreground">
          Your last area is kept for this project, here and on the dashboard.
          Smaller areas often have no Google volume. Difficulty and intent stay
          national.
        </p>
      </PopoverContent>
    </Popover>
  );
}
