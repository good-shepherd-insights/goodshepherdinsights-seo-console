import { beforeEach, expect, it, vi } from "vitest";
import { DashboardSiteService } from "./DashboardSiteService";
import { GscService } from "@/server/features/gsc/services/GscService";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";

vi.mock("@/server/features/gsc/repositories/GscConnectionRepository", () => ({
  GscConnectionRepository: { getByProjectId: vi.fn() },
}));
vi.mock("@/server/features/gsc/services/GscService", async () => ({
  ...(await import("@/server/lib/gscErrors")),
  GscService: { getPerformance: vi.fn() },
  isExpectedGrantFailure: () => false,
}));
vi.mock("./DashboardCacheService", () => ({
  DashboardCacheService: {
    gscNamespace: () => "dashboard:gsc",
    readThrough: async (input: { load: () => Promise<unknown> }) => ({
      value: await input.load(),
    }),
  },
}));

const performanceBase = {
  siteUrl: "sc-domain:example.com",
  connectedBy: null,
  request: { startDate: "2026-09-01", endDate: "2026-10-01" },
};

beforeEach(() => {
  vi.mocked(GscConnectionRepository.getByProjectId).mockResolvedValue({
    id: "connection",
    projectId: "project",
    organizationId: "org",
    siteUrl: "sc-domain:example.com",
    platform: null,
    platformHandle: null,
    connectedByUserId: "user",
    gscAccountId: "account",
    connectedAccountEmail: null,
    historySyncedThrough: null,
    sitemapWritesAllowed: false,
    indexingWritesAllowed: false,
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
  });
  vi.mocked(GscService.getPerformance).mockResolvedValue({
    ...performanceBase,
    rows: [],
  });
});
const row = (query: string, impressions = 10) => ({
  keys: [query],
  clicks: 0,
  impressions,
  ctr: 0,
  position: 12,
});

it("surfaces only queries above the threshold and absent from baseline data", async () => {
  vi.mocked(GscService.getPerformance)
    .mockResolvedValueOnce({
      ...performanceBase,
      rows: [row("new"), row("existing"), row("too small", 9)],
    })
    .mockResolvedValueOnce({ ...performanceBase, rows: [row("existing")] });
  const result = await DashboardSiteService.getEmergingQueries(
    "project",
    "org",
  );
  expect(result.value.rows.map((item) => item.query)).toEqual(["new"]);
});

it("leaves out bot searches that use Google search operators", async () => {
  vi.mocked(GscService.getPerformance).mockResolvedValueOnce({
    ...performanceBase,
    rows: [
      row("ads manager slideshow -filetype:pdf -site:youtube.com", 25),
      row("site:example.com"),
      row("new"),
    ],
  });
  const result = await DashboardSiteService.getEmergingQueries(
    "project",
    "org",
  );
  expect(result.value.rows.map((item) => item.query)).toEqual(["new"]);
});

it("checks capped baseline candidates directly so omitted older queries are not called new", async () => {
  vi.mocked(GscService.getPerformance)
    .mockResolvedValueOnce({
      ...performanceBase,
      rows: [row("older low-click query"), row("new query")],
    })
    .mockResolvedValueOnce({
      ...performanceBase,
      rows: Array.from({ length: 25000 }, (_, index) =>
        row(`baseline ${index}`),
      ),
    })
    .mockResolvedValueOnce({
      ...performanceBase,
      rows: [row("older low-click query")],
    })
    .mockResolvedValueOnce({ ...performanceBase, rows: [] });
  const result = await DashboardSiteService.getEmergingQueries(
    "project",
    "org",
  );
  expect(result.value.rows.map((item) => item.query)).toEqual(["new query"]);
});

it("finds new queries beyond Google's default first page", async () => {
  vi.mocked(GscService.getPerformance).mockImplementationOnce(
    async (input) => ({
      ...performanceBase,
      rows: input.rowLimit === 25000 ? [row("new zero-click query")] : [],
    }),
  );
  const result = await DashboardSiteService.getEmergingQueries(
    "project",
    "org",
  );
  expect(result.value.rows.map((item) => item.query)).toEqual([
    "new zero-click query",
  ]);
});
