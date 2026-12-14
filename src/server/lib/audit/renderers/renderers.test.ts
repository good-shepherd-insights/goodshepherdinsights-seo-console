import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_HTML_BYTES } from "../html-response";
import { isAuditRenderingAllowed } from "../rendering-policy";
import { createRenderer } from "./index";

const browser = vi.hoisted(() => ({ quickAction: vi.fn() }));
const workersEnv = vi.hoisted(() => ({ BROWSER: undefined as unknown }));
vi.mock("cloudflare:workers", () => ({ env: workersEnv }));

const url = "https://example.com/page";
const html =
  "<html><head><title>Rendered</title></head><body>Loaded content</body></html>";
function cloudflare(
  status = 200,
  content = html,
  finalUrl = url,
  headers: Record<string, string> = {},
) {
  return Response.json({
    success: true,
    result: content,
    meta: { status, finalUrl, headers },
  });
}
function context(overrides: Record<string, unknown> = {}, status = 200) {
  return Response.json(
    {
      success: true,
      type: "html",
      html,
      metadata: { finalUrl: url },
      finalDOMState: "loaded",
      key_metadata: { credits_consumed: 1 },
      ...overrides,
    },
    { status },
  );
}
// What Context answers a request past the account's concurrency limit.
const contextBusy = () =>
  Response.json(
    {
      error_code: "RATE_LIMITED",
      error_data: { limit_type: "concurrency", retry_after_seconds: 1 },
      key_metadata: { credits_consumed: 0 },
    },
    { status: 429 },
  );
const CLOUDFLARE_USD = 0.0005;
const CONTEXT_USD = 0.0009;

async function render(
  { withBrowser = true, withContext = true } = {},
  target = url,
) {
  workersEnv.BROWSER = withBrowser ? browser : undefined;
  vi.stubEnv("CONTEXT_API_KEY", withContext ? "context-test-key" : "");
  const usage = { usd: 0 };
  const { render: renderer } = await createRenderer({
    auditId: "audit",
    usage,
  });
  return { page: renderer(target), usage };
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe("render provider chain", () => {
  it("renders on Cloudflare with its full timeout and never calls Context", async () => {
    browser.quickAction.mockResolvedValue(
      cloudflare(200, html, url, { "set-cookie": "one\ntwo" }),
    );
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { page, usage } = await render();
    expect(await page).toEqual({ html, status: 200 });
    expect(usage.usd).toBeCloseTo(CLOUDFLARE_USD);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(browser.quickAction).toHaveBeenCalledWith("content", {
      url,
      cacheTTL: 0,
      gotoOptions: { waitUntil: "networkidle2", timeout: 20_000 },
    });
  });

  it.each([
    ["a bot challenge", cloudflare(200, "<title>Just a moment...</title>")],
    [
      "a mitigation header",
      cloudflare(200, html, url, { "Cf-MiTiGaTeD": "challenge" }),
    ],
    ["an origin block", cloudflare(403)],
    ["an origin error", cloudflare(503)],
    ["a browser error", new Response(null, { status: 500 })],
    ["another URL's page", cloudflare(200, html, "https://elsewhere.example/")],
  ])(
    "falls back to fresh full HTML from Context after %s, paying for both",
    async (_case, cloudflareResponse) => {
      browser.quickAction.mockResolvedValue(cloudflareResponse);
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(context());
      const { page, usage } = await render();
      expect(await page).toEqual({ html, status: null });
      expect(usage.usd).toBeCloseTo(CLOUDFLARE_USD + CONTEXT_USD);
      const [endpoint] = fetchMock.mock.calls[0];
      if (!(endpoint instanceof URL)) throw new Error("Expected a URL request");
      expect(endpoint.origin + endpoint.pathname).toBe(
        "https://api.context.dev/v1/web/scrape/html",
      );
      expect(Object.fromEntries(endpoint.searchParams)).toMatchObject({
        url,
        maxAgeMs: "0",
        useMainContentOnly: "false",
        "timeoutOpts[behavior]": "fail",
        "pdf[shouldParse]": "false",
      });
    },
  );

  it("does not mistake a background challenge script for a blocked page", async () => {
    browser.quickAction.mockResolvedValue(
      cloudflare(
        200,
        '<html><head><title>Our products</title><script src="/challenge-platform/check"></script></head><body>Real content</body></html>',
      ),
    );
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await (
      await render()
    ).page;
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the first MAX_HTML_BYTES of an oversized render, as the direct crawl does", async () => {
    const head = "<html><head><title>Big page</title></head><body>";
    browser.quickAction.mockResolvedValue(
      cloudflare(200, head + "x".repeat(MAX_HTML_BYTES)),
    );
    const { html: rendered } = await (await render()).page;
    expect(rendered.startsWith(head)).toBe(true);
    expect(new TextEncoder().encode(rendered).length).toBe(MAX_HTML_BYTES);
  });

  it.each([
    [cloudflare(200, html, "https://elsewhere.example/"), "refused"],
    [cloudflare(200, "  "), "refused"],
    [Response.json({ success: true, result: html }), "failed"],
  ])(
    "fails with a typed reason when the only provider returns an unusable document",
    async (response, failure) => {
      browser.quickAction.mockResolvedValue(response);
      const { page, usage } = await render({ withContext: false });
      await expect(page).rejects.toThrow("We couldn't load that page");
      await expect(page).rejects.toMatchObject({ failure });
      expect(usage.usd).toBeCloseTo(CLOUDFLARE_USD);
    },
  );

  it("fails every page when no provider is configured", async () => {
    const { page } = await render({ withBrowser: false, withContext: false });
    await expect(page).rejects.toMatchObject({ failure: "failed" });
  });

  it("reports a provider timeout as a timeout", async () => {
    browser.quickAction.mockRejectedValue(
      new DOMException("timed out", "TimeoutError"),
    );
    const { page } = await render({ withContext: false });
    await expect(page).rejects.toMatchObject({ failure: "timeout" });
  });

  it("renders through Context alone where there is no browser", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(context());
    const { page, usage } = await render({ withBrowser: false });
    expect(await page).toEqual({ html, status: null });
    expect(usage.usd).toBeCloseTo(CONTEXT_USD);
  });

  it.each([
    { success: false },
    { type: "pdf" },
    { finalDOMState: "still-loading" },
    { metadata: { finalUrl: "https://elsewhere.example/" } },
  ])(
    "rejects an unusable Context document %o but still pays its reported credit",
    async (overrides) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(context(overrides));
      const { page, usage } = await render({ withBrowser: false });
      await expect(page).rejects.toThrow("We couldn't load that page");
      expect(usage.usd).toBeCloseTo(CONTEXT_USD);
    },
  );

  it("pays usage reported on a Context error response, and calls it a timeout", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json(
        { error: "timeout", key_metadata: { credits_consumed: 1 } },
        { status: 408 },
      ),
    );
    const { page, usage } = await render({ withBrowser: false });
    await expect(page).rejects.toMatchObject({ failure: "timeout" });
    expect(usage.usd).toBeCloseTo(CONTEXT_USD);
  });

  it("never retries a failure, logging no provider payload", async () => {
    browser.quickAction.mockRejectedValue(
      new Error("private provider payload"),
    );
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("private provider payload", { status: 500 }),
      );
    const { page, usage } = await render();
    await expect(page).rejects.toThrow("We couldn't load that page");
    // A failure that reports no usage costs no Context credit.
    expect(usage.usd).toBeCloseTo(CLOUDFLARE_USD);
    expect(browser.quickAction).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain(
      "private provider payload",
    );
  });

  it("assumes one credit for a usable Context page that omits its usage", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      context({ key_metadata: undefined }),
    );
    const { page, usage } = await render({ withBrowser: false });
    await page;
    expect(usage.usd).toBeCloseTo(CONTEXT_USD);
  });

  it.each([
    "http://127.0.0.1/",
    "http://metadata.google.internal/",
    "https://name:password@example.com/",
    "file:///etc/passwd",
  ])("rejects unsafe target %s before calling a provider", async (target) => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect((await render(undefined, target)).page).rejects.toThrow(
      "We couldn't process that page",
    );
    expect(browser.quickAction).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("busy providers", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits out Context's unbilled busy answer and renders the page", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(contextBusy())
      .mockResolvedValueOnce(context());
    const { page, usage } = await render({ withBrowser: false });
    await vi.runAllTimersAsync();
    expect(await page).toEqual({ html, status: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(usage.usd).toBeCloseTo(CONTEXT_USD);
  });

  it("waits out Cloudflare's rate limit without paying for it", async () => {
    browser.quickAction
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "2" } }),
      )
      .mockResolvedValueOnce(cloudflare());
    const { page, usage } = await render();
    await vi.runAllTimersAsync();
    expect(await page).toEqual({ html, status: 200 });
    expect(usage.usd).toBeCloseTo(CLOUDFLARE_USD);
  });

  // Context runs one request per account at once; the audit must not
  // exceed it, or the second page is turned away.
  it("never runs more pages on a provider at once than it allows", async () => {
    let running = 0;
    let most = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      running -= 1;
      return context();
    });
    workersEnv.BROWSER = undefined;
    vi.stubEnv("CONTEXT_API_KEY", "context-test-key");
    const { render: renderer } = await createRenderer({ usage: { usd: 0 } });
    const pages = Promise.all([renderer(url), renderer(url), renderer(url)]);
    await vi.runAllTimersAsync();
    expect(await pages).toHaveLength(3);
    expect(most).toBe(1);
  });
});

describe("rendering availability", () => {
  it("exists when a browser is bound or a Context key is set, whatever the auth mode", async () => {
    workersEnv.BROWSER = undefined;
    // A legacy Wrangler install runs cloudflare_access with no browser.
    vi.stubEnv("AUTH_MODE", "cloudflare_access");
    expect(await isAuditRenderingAllowed()).toBe(false);
    vi.stubEnv("CONTEXT_API_KEY", "context-test-key");
    expect(await isAuditRenderingAllowed()).toBe(true);
    // An Alchemy preview runs local_noauth with a browser.
    vi.stubEnv("CONTEXT_API_KEY", "");
    vi.stubEnv("AUTH_MODE", "local_noauth");
    vi.stubEnv("AUDIT_BROWSER_RENDERING", "true");
    expect(await isAuditRenderingAllowed()).toBe(true);
  });
});
