import { describe, expect, it, vi } from "vitest";

const { listSections } = vi.hoisted(() => ({ listSections: vi.fn() }));

vi.mock("@/server/features/dashboard/repositories/ToolRunRepository", () => ({
  ToolRunRepository: { listRuns: async () => [] },
}));
vi.mock("@/server/features/local-seo/repositories/LocalSeoRepository", () => ({
  LocalSeoRepository: { listTrackers: async () => [] },
}));
vi.mock(
  "@/server/features/rank-tracking/repositories/RankTrackingRepository",
  () => ({ RankTrackingRepository: { getConfigsForProject: async () => [] } }),
);
vi.mock(
  "@/server/features/project-context/repositories/ProjectContextRepository",
  () => ({ ProjectContextRepository: { listSections } }),
);

import { KeywordAreaService } from "./KeywordAreaService";

describe("KeywordAreaService.getDefaultArea", () => {
  it("takes the business's state from its overview without a tracker", async () => {
    listSections.mockResolvedValue([
      {
        key: "business_overview",
        content: "Growth services for West Virginia and Maryland businesses.",
      },
    ]);
    await expect(
      KeywordAreaService.getDefaultArea("project", { locationCode: 2840 }),
    ).resolves.toEqual({
      locationCode: 2840,
      locationName: "West Virginia,United States",
      businessState: "West Virginia,United States",
    });
  });
});
