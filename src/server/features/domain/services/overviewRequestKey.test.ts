import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));
const listAll = vi.fn();
vi.mock("@/server/features/saved-results/SavedResultRepository", () => ({
  SavedResultRepository: { listAll },
}));

const { DomainService, overviewRequestKey } =
  await import("@/server/features/domain/services/DomainService");

const market = {
  organizationId: "org-1",
  projectId: "proj-1",
  domain: "example.com",
  locationCode: 2840,
  languageCode: "en",
};

describe("saved Domain Overview lookup", () => {
  beforeEach(() => {
    listAll.mockReset().mockResolvedValue([]);
  });

  it("finds the page's saved overview when the share path adds userId", async () => {
    // The Share report path passes userId along with the market.
    const shareInput = { ...market, userId: "user-1" };
    await DomainService.listSavedOverviews(shareInput);
    expect(listAll).toHaveBeenCalledWith(
      "proj-1",
      await overviewRequestKey(market),
    );
  });
});
