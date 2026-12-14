import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/lib/runtime-env", () => ({
  getOptionalEnvValue: vi.fn(async () => "psi-key"),
}));

import { fetchPagespeedResult } from "@/server/lib/pagespeed";

const report = {
  lighthouseResult: {
    categories: { performance: { score: 0.9, auditRefs: [] } },
    audits: {},
  },
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchPagespeedResult", () => {
  it("tries a rate-limited check again and keeps the key and both strategies apart", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429 }))
      .mockResolvedValueOnce(Response.json(report));

    const result = fetchPagespeedResult({
      url: "https://example.com/",
      strategy: "desktop",
    });
    await vi.runAllTimersAsync();

    expect((await result).scores.performance).toBe(90);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const input = fetchMock.mock.calls[0]?.[0];
    const sent = new URL(typeof input === "string" ? input : "about:blank");
    expect(sent.searchParams.get("strategy")).toBe("desktop");
    expect(sent.searchParams.get("key")).toBe("psi-key");
    expect(sent.searchParams.getAll("category")).toEqual([
      "performance",
      "accessibility",
      "best-practices",
      "seo",
    ]);
  });

  it("does not retry a page Google could not load, and keeps its message", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { error: { message: "Lighthouse returned error: NO_FCP." } },
        { status: 400 },
      ),
    );

    await expect(
      fetchPagespeedResult({ url: "https://example.com/", strategy: "mobile" }),
    ).rejects.toThrow("Lighthouse returned error: NO_FCP.");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
