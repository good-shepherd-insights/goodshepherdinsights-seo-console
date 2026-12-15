import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeGa4Connection } from "./ga4-test-fixtures";
import { Ga4VisitorsService } from "./Ga4VisitorsService";

const mocks = vi.hoisted(() => ({
  getByProjectId: vi.fn(),
  runReport: vi.fn(),
  runRealtimeReport: vi.fn(),
}));

vi.mock("@/server/features/ga4/repositories/Ga4ConnectionRepository", () => ({
  Ga4ConnectionRepository: { getByProjectId: mocks.getByProjectId },
}));

vi.mock("@/server/lib/ga4Client", () => ({
  createGa4DataClient: () => ({
    runReport: mocks.runReport,
    runRealtimeReport: mocks.runRealtimeReport,
  }),
}));

describe("Ga4VisitorsService", () => {
  beforeEach(() => {
    mocks.getByProjectId.mockResolvedValue(makeGa4Connection());
  });

  it("reads the last N complete property days, in day order, with GA4's limits as warnings", async () => {
    mocks.runReport.mockResolvedValue({
      dimensionHeaders: [{ name: "date" }],
      metricHeaders: [{ name: "totalUsers" }],
      rows: [
        {
          dimensionValues: [{ value: "20260801" }],
          metricValues: [{ value: "5" }],
        },
      ],
      rowCount: 1,
      metadata: { subjectToThresholding: true },
    });

    const result = await Ga4VisitorsService.runBuilderReport(
      {
        projectId: "project_1",
        metrics: ["totalUsers"],
        splitBy: "date",
        days: 7,
      },
      // 02:00 UTC is still Aug 7 in New York: Aug 6 is the last complete day.
      { now: new Date("2026-08-08T02:00:00Z") },
    );

    expect(mocks.runReport).toHaveBeenCalledWith(
      expect.objectContaining({
        dateRanges: [{ startDate: "2026-07-31", endDate: "2026-08-06" }],
        orderBys: [{ dimension: { dimensionName: "date" } }],
      }),
    );
    expect(result.rows).toEqual([
      { value: "2026-08-01", metrics: { totalUsers: 5 } },
    ]);
    expect(result.warnings).toHaveLength(1);
  });

  it("reads live visitors from the last 30 minutes only", async () => {
    mocks.runRealtimeReport.mockImplementation(
      (request: { dimensions: Array<{ name: string }> }) => ({
        dimensionHeaders: request.dimensions,
        metricHeaders: [{ name: "activeUsers" }],
        rows: [
          {
            dimensionValues: [{ value: "mobile" }],
            metricValues: [{ value: "3" }],
          },
        ],
      }),
    );

    const result = await Ga4VisitorsService.getLiveVisitors({
      projectId: "project_1",
    });

    expect(mocks.runRealtimeReport).toHaveBeenCalledWith(
      expect.objectContaining({
        minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }],
      }),
    );
    expect(result.devices).toEqual([{ name: "mobile", people: 3 }]);
  });
});
