import { describe, expect, it } from "vitest";
import { parsePagespeedPayload } from "@/server/lib/pagespeedPayload";
import { readStoredLighthousePayload } from "@/server/lib/lighthousePayload";

describe("parsePagespeedPayload", () => {
  it("stores only issue-level lighthouse data and key metadata", () => {
    const parsed = parsePagespeedPayload(
      {
        lighthouseResult: {
          requestedUrl: "https://everyapp.dev/",
          finalUrl: "https://everyapp.dev/",
          lighthouseVersion: "12.2.0",
          categories: {
            performance: {
              score: 0.54,
              auditRefs: [{ id: "unused-javascript" }],
            },
            accessibility: { score: 0.93, auditRefs: [] },
            "best-practices": { score: 0.79, auditRefs: [] },
            seo: { score: 0.92, auditRefs: [] },
          },
          audits: {
            "unused-javascript": {
              title: "Reduce unused JavaScript",
              description: "Trim dead code.",
              score: 0,
              scoreDisplayMode: "metricSavings",
              displayValue: "Potential savings of 188 KiB",
              numericValue: 193002,
              details: {
                overallSavingsMs: 1270,
                overallSavingsBytes: 193002,
                items: [
                  {
                    url: "https://cdn.example.com/app.js",
                    wastedBytes: 193002,
                  },
                ],
              },
            },
            interactive: {
              title: "Time to Interactive",
              description: "Time until the page becomes interactive.",
              score: 0.13,
              scoreDisplayMode: "numeric",
              displayValue: "12.8 s",
              numericValue: 12800,
            },
          },
        },
      },
      {
        url: "https://everyapp.dev/",
        strategy: "mobile",
      },
    );

    const { report } = readStoredLighthousePayload(JSON.stringify(parsed));

    expect(parsed.metrics.timeToInteractive.displayValue).toBe("12.8 s");
    expect(parsed).toMatchObject({
      version: 2,
      source: "pagespeed-insights",
      hasIssueDetails: true,
      metadata: {
        requestedUrl: "https://everyapp.dev/",
        finalUrl: "https://everyapp.dev/",
        strategy: "mobile",
        lighthouseVersion: "12.2.0",
        taskId: null,
        cost: null,
      },
      scores: {
        performance: 54,
        accessibility: 93,
        "best-practices": 79,
        seo: 92,
      },
      metrics: {
        timeToInteractive: {
          score: 13,
          displayValue: "12.8 s",
          numericValue: 12800,
        },
      },
    });
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ auditKey: "interactive" }),
      ]),
    );
    expect(parsed).not.toHaveProperty("lighthouseResult");

    expect(report.hasIssueDetails).toBe(true);
    expect(report.issues).toEqual([
      expect.objectContaining({
        auditKey: "unused-javascript",
        category: "performance",
        impactMs: 1270,
        impactBytes: 193002,
        title: "Reduce unused JavaScript",
      }),
    ]);
  });

  it("keeps Google's real-visitor timings, with layout shift back on its own scale", () => {
    const parsed = parsePagespeedPayload(
      {
        lighthouseResult: {
          categories: { performance: { score: 0.9, auditRefs: [] } },
          audits: {},
        },
        // Shapes as PageSpeed Insights returns them: a page without enough
        // visits has no metrics; the site as a whole does.
        loadingExperience: { initial_url: "https://everyapp.dev/" },
        originLoadingExperience: {
          metrics: {
            LARGEST_CONTENTFUL_PAINT_MS: { percentile: 1255, category: "FAST" },
            INTERACTION_TO_NEXT_PAINT: { percentile: 97, category: "FAST" },
            CUMULATIVE_LAYOUT_SHIFT_SCORE: {
              percentile: 12,
              category: "AVERAGE",
            },
          },
        },
      },
      { url: "https://everyapp.dev/", strategy: "mobile" },
    );
    expect(parsed.realVisitors).toEqual({
      page: null,
      origin: { lcpMs: 1255, inpMs: 97, cls: 0.12 },
    });
  });

  it("throws when the lighthouse response has no category scores", () => {
    expect(() =>
      parsePagespeedPayload(
        {
          lighthouseResult: {
            requestedUrl: "https://everyapp.dev/blog/category/cyber-security",
            finalUrl: "https://everyapp.dev/blog/category/cyber-security/",
            lighthouseVersion: "12.2.0",
            categories: {
              performance: { score: null, auditRefs: [] },
              accessibility: { score: null, auditRefs: [] },
              "best-practices": { score: null, auditRefs: [] },
              seo: { score: null, auditRefs: [] },
            },
            audits: {},
          },
        },
        {
          url: "https://everyapp.dev/blog/category/cyber-security",
          strategy: "desktop",
        },
      ),
    ).toThrow("We're having a moment");
  });

  it("rejects a report whose audit fields are off-spec", () => {
    expect(() =>
      parsePagespeedPayload(
        {
          lighthouseResult: {
            categories: {
              performance: {
                score: 0.54,
                auditRefs: [{ id: "unused-javascript" }],
              },
            },
            audits: {
              "unused-javascript": { title: 42, score: 0 },
            },
          },
        },
        { url: "https://everyapp.dev/", strategy: "mobile" },
      ),
    ).toThrow("We're having a moment");
  });

  it("reads audits whose details.items is a single object", () => {
    const parsed = parsePagespeedPayload(
      {
        lighthouseResult: {
          categories: {
            performance: {
              score: 0.54,
              auditRefs: [{ id: "document-latency-insight" }],
            },
          },
          audits: {
            "document-latency-insight": {
              title: "Document request latency",
              score: 0,
              scoreDisplayMode: "metricSavings",
              details: { items: { url: "https://everyapp.dev/" } },
            },
          },
        },
      },
      { url: "https://everyapp.dev/", strategy: "mobile" },
    );

    expect(parsed.issues).toEqual([
      expect.objectContaining({
        auditKey: "document-latency-insight",
        items: ['{"url":"https://everyapp.dev/"}'],
      }),
    ]);
  });
});
