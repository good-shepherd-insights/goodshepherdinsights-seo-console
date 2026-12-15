import { describe, expect, it } from "vitest";
import {
  cannibalization,
  changePoints,
  decay,
} from "@/server/features/analyses/analysisMath";

// Day-to-day noise that repeats, so the series are the same every run.
const wobble = (i: number) => [0, 3, -2, 1, -3, 2, -1][i % 7];

describe("changePoints", () => {
  it("dates a step down", () => {
    const values = Array.from(
      { length: 60 },
      (_, i) => (i < 35 ? 100 : 60) + wobble(i),
    );
    const { points } = changePoints(values);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ index: 35, shape: "level_shift" });
    expect(points[0].afterMean).toBeLessThan(points[0].beforeMean);
  });

  it("reports no step on a steady ramp", () => {
    const values = Array.from({ length: 60 }, (_, i) => 50 + 2 * i + wobble(i));
    expect(changePoints(values).points).toEqual([]);
  });

  it("calls a dip that comes back within three weeks one transient dip", () => {
    const values = Array.from(
      { length: 70 },
      (_, i) => (i >= 28 && i < 46 ? 40 : 100) + wobble(i),
    );
    const { points } = changePoints(values);
    expect(points.map((point) => [point.index, point.shape])).toEqual([
      [28, "transient_dip"],
      [46, "transient_dip"],
    ]);
  });

  it("needs two 14-day segments", () => {
    expect(changePoints(Array.from({ length: 27 }, () => 5)).reason).toBe(
      "too_short",
    );
  });
});

const row = (
  key: string,
  clicks: number,
  impressions: number,
  position: number,
) => ({
  key,
  clicks,
  impressions,
  position,
});

describe("decay", () => {
  it("grades losses and names the likely cause", () => {
    const before = [
      row("/ranking", 100, 1000, 3),
      row("/demand", 100, 1000, 3),
      row("/steady", 100, 1000, 3),
      row("/gone", 50, 500, 4),
      row("/tiny", 4, 500, 4),
    ];
    const now = [
      row("/ranking", 40, 900, 6),
      row("/demand", 70, 400, 3),
      row("/steady", 95, 1000, 3),
    ];
    const { rows, unobserved } = decay(now, before, {
      curDays: 28,
      prevDays: 28,
    });
    expect(rows.map((r) => [r.key, r.severity, r.pattern])).toEqual([
      ["/ranking", "severe", "ranking_loss"],
      ["/demand", "moderate", "demand_drop"],
    ]);
    // Missing now is unobserved, not a 100% loss; under 5 clicks is ignored.
    expect(unobserved.map((r) => r.key)).toEqual(["/gone"]);
  });

  it("scales the baseline per day when the periods differ", () => {
    const { rows } = decay([row("/a", 50, 500, 3)], [row("/a", 200, 2000, 3)], {
      curDays: 14,
      prevDays: 28,
    });
    expect(rows[0]).toMatchObject({ clicksLost: 50, lossPct: 50 });
  });
});

describe("cannibalization", () => {
  it("finds searches split between pages, with sitelinks last", () => {
    const leads = cannibalization([
      {
        query: "roof repair",
        page: "/a",
        clicks: 5,
        impressions: 50,
        position: 6,
      },
      {
        query: "roof repair",
        page: "/b",
        clicks: 4,
        impressions: 50,
        position: 7,
      },
      { query: "brand", page: "/", clicks: 90, impressions: 300, position: 1 },
      {
        query: "brand",
        page: "/about",
        clicks: 10,
        impressions: 300,
        position: 1.2,
      },
      { query: "gutters", page: "/g", clicks: 9, impressions: 95, position: 4 },
      { query: "gutters", page: "/h", clicks: 0, impressions: 5, position: 30 },
    ]);
    expect(
      leads.map((lead) => [lead.query, lead.entropy, lead.likelySitelinks]),
    ).toEqual([
      ["roof repair", 1, false],
      ["brand", 1, true],
    ]);
  });
});
