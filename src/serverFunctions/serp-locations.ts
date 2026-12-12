import { createServerFn } from "@tanstack/react-start";
import { sort } from "remeda";
import { z } from "zod";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";
import { fetchSerpLocationsForCountry } from "@/server/lib/dataforseo/serp-locations";
import { rankSerpLocations } from "@/shared/serp-location-search";

/** ISO 3166-1 alpha-2, e.g. "us" — DataForSEO rejects country names. */
const countryCodeField = z.string().regex(/^[a-z]{2}$/i);

const searchSerpLocationsSchema = z.object({
  query: z.string().min(1).max(100),
  countryCode: countryCodeField,
});

export const searchSerpLocations = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(searchSerpLocationsSchema)
  .handler(async ({ data }) => {
    const all = await fetchSerpLocationsForCountry(data.countryCode);
    return rankSerpLocations(data.query, all, data.countryCode);
  });

/**
 * Warm the per-country location cache so the first real search is fast.
 * Fired when the user switches to Local targeting; the first search per
 * country otherwise pays the full ~9.5MB DataForSEO fetch (~3s).
 */
export const prewarmSerpLocations = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(z.object({ countryCode: countryCodeField }))
  .handler(async ({ data }) => {
    await fetchSerpLocationsForCountry(data.countryCode);
    return { warmed: true };
  });

const byName = (a: { locationName: string }, b: { locationName: string }) =>
  a.locationName.localeCompare(b.locationName);

/**
 * The Area picker's lists: a country's states, or the counties and cities
 * inside one state ("Maryland,United States"). Same registry as the search.
 */
export const listSerpAreas = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(
    z.object({
      countryCode: countryCodeField,
      within: z.string().min(1).max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const all = await fetchSerpLocationsForCountry(data.countryCode);
    const within = data.within;
    if (!within)
      return sort(
        all.filter((location) => location.locationType === "State"),
        byName,
      );
    return sort(
      all.filter(
        (location) =>
          location.locationName.endsWith(`,${within}`) &&
          ["County", "City", "Municipality"].includes(location.locationType),
      ),
      byName,
    );
  });
