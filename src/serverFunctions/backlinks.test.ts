import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { getBacklinksRows } from "./backlinks";

const { savedResult, profileBacklinksPage } = vi.hoisted(() => ({
  savedResult: vi.fn(
    (input: { request: unknown; fetch: () => Promise<unknown> }) =>
      input.fetch(),
  ),
  profileBacklinksPage: vi.fn(async () => ({ rows: [] })),
}));
vi.mock("@/server/features/saved-results/savedResult", () => ({
  savedResult,
}));
vi.mock("@/server/features/backlinks/services/BacklinksService", () => ({
  BacklinksService: { profileBacklinksPage },
}));
vi.mock("@/server/features/dashboard/services/DashboardToolRunService", () => ({
  DashboardToolRunService: {},
}));
vi.mock("@/serverFunctions/middleware", () => ({ requireProjectContext: [] }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({
      validator: (schema: z.ZodType) => ({
        handler:
          (handler: (input: { data: unknown; context: object }) => unknown) =>
          ({ data }: { data: unknown }) =>
            handler({ data: schema.parse(data), context: {} }),
      }),
    }),
  }),
}));

describe("getBacklinksRows", () => {
  it("saves one run under a key that paging, sort and filters never change", async () => {
    const request = { projectId: "p1", target: "example.com" };
    await getBacklinksRows({ data: { ...request, page: 1, pageSize: 50 } });
    await getBacklinksRows({
      data: {
        ...request,
        page: 3,
        pageSize: 200,
        sortField: "rank",
        sortOrder: "asc",
        filters: { linkType: "dofollow" },
        mode: "one_per_domain",
        hideSpam: true,
      },
    });

    const [first, second] = savedResult.mock.calls.map(([input]) => input);
    expect(first?.request).toEqual(second?.request);
    // Every link, spam included, so the client can derive each view.
    expect(profileBacklinksPage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        page: 1,
        pageSize: 1000,
        filters: {},
        mode: "as_is",
        hideSpam: false,
      }),
      {},
      { hideSpam: false },
    );
  });
});
