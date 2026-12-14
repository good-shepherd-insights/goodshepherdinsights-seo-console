import { sortBy } from "remeda";
import { ToolRunRepository } from "@/server/features/dashboard/repositories/ToolRunRepository";
import { ProjectContextRepository } from "@/server/features/project-context/repositories/ProjectContextRepository";
import { LocalSeoRepository } from "@/server/features/local-seo/repositories/LocalSeoRepository";
import { RankTrackingRepository } from "@/server/features/rank-tracking/repositories/RankTrackingRepository";
import { DEFAULT_LOCATION_CODE } from "@/shared/keyword-locations";
import { REGION_ABBREVIATIONS } from "@/shared/serp-location-search";

// Longest first, so "West Virginia" wins over "Virginia" at the same spot.
const STATE_NAME = new RegExp(
  `\\b(${sortBy(Object.values(REGION_ABBREVIATIONS.us), [
    (name) => name.length,
    "desc",
  ]).join("|")})\\b`,
);

/**
 * The business's US state as a location name ("Maryland,United States"): from
 * its Google Maps address in Local SEO ("…, Annapolis, MD 21401"), else from a
 * local Rank tracking area, else the first state named in the business
 * overview ("…businesses across Maryland's counties…"). Null when none is.
 */
async function getBusinessState(projectId: string) {
  const states = REGION_ABBREVIATIONS.us;
  const [trackers, configs, sections] = await Promise.all([
    LocalSeoRepository.listTrackers(projectId),
    RankTrackingRepository.getConfigsForProject(projectId),
    ProjectContextRepository.listSections(projectId),
  ]);
  for (const tracker of trackers) {
    const code = tracker.address?.match(/,\s*([A-Z]{2})\s+\d{5}/)?.[1];
    const state = code ? states[code.toLowerCase()] : undefined;
    if (state) return `${state},United States`;
  }
  const stateNames = new Set(Object.values(states));
  for (const config of configs) {
    const parts = config.locationName?.split(",") ?? [];
    const state = parts.at(-2);
    if (parts.at(-1) === "United States" && state && stateNames.has(state))
      return `${state},United States`;
  }
  const overview = sections.find(
    (section) => section.key === "business_overview",
  )?.content;
  const named = overview?.match(STATE_NAME)?.[0];
  return named ? `${named},United States` : null;
}

/**
 * Where Keyword research searches by default, on its page and the dashboard:
 * the area of the project's last search, else its market with the business's
 * state in the US. Stored per project; reading it buys nothing.
 */
async function getDefaultArea(
  projectId: string,
  project: { locationCode: number },
) {
  const [runs, businessState] = await Promise.all([
    ToolRunRepository.listRuns(projectId, "keyword_research"),
    getBusinessState(projectId),
  ]);
  const last = runs[0];
  if (last?.locationCode)
    return {
      locationCode: last.locationCode,
      locationName: last.locationName ?? null,
      businessState,
    };
  const locationCode = project.locationCode || DEFAULT_LOCATION_CODE;
  return {
    locationCode,
    locationName: locationCode === DEFAULT_LOCATION_CODE ? businessState : null,
    businessState,
  };
}

export const KeywordAreaService = { getDefaultArea };
