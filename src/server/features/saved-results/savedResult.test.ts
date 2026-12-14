import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAVED_ONLY_HEADER } from "@/shared/saved-results";
import { savedResult } from "./savedResult";

const { getNewest } = vi.hoisted(() => ({
  getNewest: vi.fn<() => Promise<unknown>>(),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: new Headers({ [SAVED_ONLY_HEADER]: "1" }) }),
}));
vi.mock("@/server/features/saved-results/SavedResultRepository", () => ({
  SavedResultRepository: { getNewest, save: vi.fn() },
}));
// Both reach Workers bindings; a saved-only miss must stop before either runs.
vi.mock("@/server/lib/r2-cache", () => ({}));
vi.mock("@/server/lib/dataforseo/reported-market", () => ({}));

beforeEach(() => {
  getNewest.mockResolvedValue(null);
});

describe("savedResult", () => {
  it("never buys on a saved-only open with nothing saved", async () => {
    const fetch = vi.fn(async () => ({ rows: [] }));

    await expect(
      savedResult({
        kind: "overview",
        context: { projectId: "p1", organizationId: "o1" },
        target: "example.com",
        request: "key",
        fetch,
      }),
    ).rejects.toMatchObject({ code: "NOT_SAVED" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
