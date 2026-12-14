import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/lib/runtime-env", () => ({
  // AUTH_MODE unset: the deployment holds the DataForSEO key.
  getOptionalEnvValue: vi.fn(async () => undefined),
  getRequiredEnvValue: vi.fn(async () => "encoded-credentials"),
}));

import { dataforseoPost } from "@/server/lib/dataforseo/core";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A fetch that never answers until its signal aborts, like a stalled host. */
const stalled = (_url: RequestInfo | URL, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

/** Hands out each deadline as a controller the test fires, by its length. */
function deadlines() {
  const made: { ms: number; controller: AbortController }[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    made.push({ ms, controller });
    return controller.signal;
  });
  const fire = (ms: number, n: number) =>
    made
      .filter((d) => d.ms === ms)
      .at(n)
      ?.controller.abort(new DOMException("timed out", "TimeoutError"));
  const count = (ms: number) => made.filter((d) => d.ms === ms).length;
  return { fire, count };
}

describe("DataForSEO transport", () => {
  it("retries a transient 5xx on idempotent reads and returns the parsed envelope", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("upstream failure", { status: 503 }))
      .mockResolvedValueOnce(Response.json({ status_code: 20000, tasks: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      dataforseoPost("/v3/backlinks/summary/live", []),
    ).resolves.toEqual({ status_code: 20000, tasks: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.dataforseo.com/v3/backlinks/summary/live");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Basic encoded-credentials",
    );
    expect(new Headers(init?.headers).get("Accept-Encoding")).toBe("gzip");
  });

  // The Docker edition's runtime hands the body over still gzipped because we
  // set Accept-Encoding ourselves; parsing it raw failed every call.
  it("inflates a body the runtime left gzipped", async () => {
    const envelope = { status_code: 20000, tasks: [] };
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(gzipSync(JSON.stringify(envelope)), {
          headers: { "Content-Encoding": "gzip" },
        }),
      ),
    );

    await expect(
      dataforseoPost("/v3/backlinks/summary/live", []),
    ).resolves.toEqual(envelope);
  });

  // An unverified account answers with HTTP 403 (status_code 40104). Left as
  // INTERNAL_ERROR it reached self-hosters as "an unexpected error occurred".
  it("maps a 403 to DATAFORSEO_AUTH_FAILED", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ status_code: 40104 }, { status: 403 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      dataforseoPost("/v3/backlinks/summary/live", []),
    ).rejects.toMatchObject({ code: "DATAFORSEO_AUTH_FAILED" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  // Seen in production: one DataForSEO host accepts the connection and never
  // answers. The stalled attempt is dropped and the read asked again.
  it("retries a read whose attempt stalls and returns the next answer", async () => {
    const deadline = deadlines();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(stalled)
      .mockResolvedValueOnce(Response.json({ status_code: 20000, tasks: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const result = dataforseoPost(
      "/v3/dataforseo_labs/google/ranked_keywords/live",
      [],
    );
    await vi.waitFor(() => expect(deadline.count(25_000)).toBe(1));
    deadline.fire(25_000, 0);

    await expect(result).resolves.toEqual({ status_code: 20000, tasks: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops at three attempts when every one stalls", async () => {
    const deadline = deadlines();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(stalled);
    vi.stubGlobal("fetch", fetchMock);

    const result = dataforseoPost(
      "/v3/dataforseo_labs/google/ranked_keywords/live",
      [],
    );
    for (const n of [0, 1]) {
      await vi.waitFor(() => expect(deadline.count(25_000)).toBe(n + 1));
      deadline.fire(25_000, n);
    }
    // The last attempt has no retry left, so the overall budget ends it.
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    deadline.fire(90_000, 0);

    await expect(result).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries a 429 on a read", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("slow down", { status: 429 }))
      .mockResolvedValueOnce(Response.json({ status_code: 20000, tasks: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      dataforseoPost("/v3/backlinks/summary/live", []),
    ).resolves.toEqual({ status_code: 20000, tasks: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never replays a billed call that stalls", async () => {
    const deadline = deadlines();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(stalled);
    vi.stubGlobal("fetch", fetchMock);

    const result = dataforseoPost(
      "/v3/business_data/google/reviews/task_post",
      [],
      { maxServerErrorRetries: 0 },
    );
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    deadline.fire(90_000, 0);

    await expect(result).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(deadline.count(25_000)).toBe(0);
  });

  it("lets a read that opts out of the attempt deadline run to its answer", async () => {
    const deadline = deadlines();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(stalled);
    vi.stubGlobal("fetch", fetchMock);

    const result = dataforseoPost("/v3/serp/google/organic/live/advanced", [], {
      attemptTimeoutMs: null,
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    deadline.fire(90_000, 0);

    await expect(result).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(deadline.count(25_000)).toBe(0);
  });

  // An abort that isn't one attempt's own deadline arrives as a bare
  // DOMException. Left unclassified it escapes as an anonymous INTERNAL_ERROR,
  // and the budget is spent, so it is not retried. Both names are reachable:
  // the shared budget aborts with TimeoutError, Lighthouse's own controller
  // with AbortError.
  it.each(["TimeoutError", "AbortError"])(
    "maps a %s abort to UPSTREAM_UNAVAILABLE without retrying",
    async (name) => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockRejectedValue(new DOMException("aborted", name));
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        dataforseoPost("/v3/serp/google/organic/live/advanced", []),
      ).rejects.toMatchObject({
        code: "UPSTREAM_UNAVAILABLE",
        name: "DataForSEOTimeoutError",
      });
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  // Seen in production: headers arrive in time, then the deadline aborts
  // while the body is still streaming in.
  it("maps a timeout while reading the body to UPSTREAM_UNAVAILABLE", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new DOMException("aborted", "TimeoutError"));
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(new Response(body)),
    );

    await expect(
      dataforseoPost("/v3/dataforseo_labs/google/ranked_keywords/live", []),
    ).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
      name: "DataForSEOTimeoutError",
    });
  });
});
