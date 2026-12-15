import { beforeEach, describe, expect, it, vi } from "vitest";
import { GscApiError } from "@/server/lib/gscErrors";
import { GOOGLE_WRITE_ATTESTATIONS, GOOGLE_WRITE_SCOPES } from "@/shared/gsc";
import { IndexingService } from "./IndexingService";
import { SitemapService } from "./SitemapService";

// Nothing here reaches Google or the network: the Search Console client and
// the site fetch are mocked; the attempt records run on real SQLite.
const { testDb, mocks } = await vi.hoisted(async () => {
  const { createAiVisibilityTestDb } =
    await import("@/server/features/ai-visibility/aiVisibilityTestDb");
  return {
    testDb: await createAiVisibilityTestDb(),
    mocks: {
      listSites: vi.fn(),
      submitSitemap: vi.fn(),
      getSitemap: vi.fn(),
      publishUrlUpdated: vi.fn(),
      getUrlNotificationMetadata: vi.fn(),
      publicFetch: vi.fn(),
    },
  };
});
vi.mock("cloudflare:workers", () => ({ env: { DATABASE_PROVIDER: "d1" } }));
vi.mock("@/db", () => ({ db: testDb.db }));
vi.mock("@/server/features/google/googleOAuth", () => ({
  createGoogleAuthorizationUrl: vi.fn(),
  GSC_INTEGRATION: {},
}));
vi.mock("@/server/features/google/googleAccess", () => ({
  getGoogleAccessMode: async () => "own_client",
}));
vi.mock("@/server/features/gsc/repositories/GscConnectionRepository", () => ({
  GscConnectionRepository: {
    getByProjectId: async () => ({
      siteUrl: "sc-domain:example.com",
      connectedByUserId: "user",
      gscAccountId: "google-sub",
      connectedAccountEmail: null,
    }),
  },
}));
vi.mock("@/server/lib/gscClient", () => ({
  createGscClient: () => mocks,
}));
vi.mock("@/server/lib/audit/url-policy", () => ({
  normalizeAndValidateStartUrl: async (url: string) => url,
}));
vi.mock("@/server/lib/public-fetch", () => ({
  publicFetch: mocks.publicFetch,
}));

const owner = { userId: "user", role: "owner", projectId: "project" };
const SITEMAP = "https://www.example.com/sitemap.xml";
const PAGE = "https://www.example.com/jobs/1";
const sitemapBody = (loc: string) =>
  `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${loc}</loc></url></urlset>`;
const pageWith = (jsonLd: object) =>
  `<html><head><script type="application/ld+json">${JSON.stringify(jsonLd)}</script></head><body></body></html>`;
const send = (url: string, kind: "sitemap" | "indexing") => ({
  url,
  attestationVersion: GOOGLE_WRITE_ATTESTATIONS[kind].version,
});

async function grant(...kinds: Array<"sitemap" | "indexing">) {
  const scope = [
    "https://www.googleapis.com/auth/webmasters.readonly",
    ...kinds.map((kind) => GOOGLE_WRITE_SCOPES[kind]),
  ].join(",");
  await testDb.client.execute({
    sql: `INSERT INTO account (id, account_id, provider_id, user_id, scope, updated_at)
          VALUES ('grant', 'google-sub', 'google-search-console', 'user', ?, 0)`,
    args: [scope],
  });
}

const attempts = async () =>
  (
    await testDb.client.execute(
      "SELECT kind, target_url, result FROM google_write_attempts ORDER BY created_at",
    )
  ).rows.map((row) => ({ ...row }));

beforeEach(async () => {
  await testDb.seedProject();
  // shortcut: the integrator generates this table's migration; until then
  // the test creates it with the schema's columns.
  await testDb.client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS google_write_attempts (
      id text PRIMARY KEY NOT NULL, project_id text NOT NULL, user_id text NOT NULL,
      kind text NOT NULL, site_url text NOT NULL, target_url text NOT NULL,
      attestation_version text NOT NULL, attested integer NOT NULL,
      result text NOT NULL, error text, created_at text NOT NULL);
    DELETE FROM google_write_attempts;
    DELETE FROM account;
    DELETE FROM user;
    INSERT INTO user (id, name, email) VALUES ('user', 'User', 'user@example.com');
  `);
  mocks.listSites.mockResolvedValue([
    { siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" },
  ]);
  mocks.submitSitemap.mockResolvedValue(undefined);
  mocks.getSitemap.mockResolvedValue({ path: SITEMAP, isPending: true });
  mocks.publishUrlUpdated.mockResolvedValue(undefined);
  mocks.getUrlNotificationMetadata.mockResolvedValue({
    latestUpdate: { notifyTime: "2026-12-14T10:00:00Z" },
  });
  mocks.publicFetch.mockImplementation(
    async () => new Response(sitemapBody("https://www.example.com/a")),
  );
});

describe("sitemap submit", () => {
  it("sends once per property per 24 hours", async () => {
    await grant("sitemap");
    const first = await SitemapService.submit(owner, send(SITEMAP, "sitemap"));
    expect(first.status).toBe("submitted");
    const second = await SitemapService.submit(
      owner,
      send("https://www.example.com/other.xml", "sitemap"),
    );
    expect(second).toMatchObject({ status: "checked", ready: false });
    expect(mocks.submitSitemap).toHaveBeenCalledTimes(1);
    expect(await attempts()).toEqual([
      { kind: "sitemap", target_url: SITEMAP, result: "submitted" },
      {
        kind: "sitemap",
        target_url: "https://www.example.com/other.xml",
        result: "refused",
      },
    ]);
  });

  it("refuses a sitemap that lists another site's pages", async () => {
    await grant("sitemap");
    mocks.publicFetch.mockResolvedValue(
      new Response(sitemapBody("https://elsewhere.test/a")),
    );
    const result = await SitemapService.submit(owner, send(SITEMAP, "sitemap"));
    expect(result).toMatchObject({ status: "checked", ready: false });
    expect(mocks.submitSitemap).not.toHaveBeenCalled();
  });

  it("refuses without the write permission or a current attestation", async () => {
    expect(
      await SitemapService.submit(owner, send(SITEMAP, "sitemap")),
    ).toEqual({ status: "needs_permission" });
    await grant("sitemap");
    expect(
      await SitemapService.submit(owner, {
        url: SITEMAP,
        attestationVersion: "old",
      }),
    ).toEqual({ status: "stale_attestation" });
    expect(mocks.submitSitemap).not.toHaveBeenCalled();
  });

  it("is for owners and admins only", async () => {
    await expect(
      SitemapService.submit(
        { ...owner, role: "member" },
        send(SITEMAP, "sitemap"),
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps the window closed when Google may have received it", async () => {
    await grant("sitemap");
    mocks.submitSitemap.mockRejectedValue(new GscApiError(503, "down"));
    expect(
      await SitemapService.submit(owner, send(SITEMAP, "sitemap")),
    ).toMatchObject({ status: "failed" });
    expect(await attempts()).toMatchObject([{ result: "uncertain" }]);
  });
});

describe("Submit to Google (Indexing API)", () => {
  it("sends a livestream page once a day and reads Google's record back", async () => {
    await grant("indexing");
    mocks.publicFetch.mockImplementation(
      async () =>
        new Response(
          pageWith({
            "@context": "https://schema.org",
            "@type": "VideoObject",
            publication: { "@type": "BroadcastEvent", isLiveBroadcast: true },
          }),
        ),
    );
    expect(
      await IndexingService.publish(owner, send(PAGE, "indexing")),
    ).toMatchObject({
      status: "sent",
      googleReceivedAt: "2026-12-14T10:00:00Z",
    });
    expect(
      await IndexingService.publish(owner, send(PAGE, "indexing")),
    ).toMatchObject({ status: "recently_sent" });
    expect(mocks.publishUrlUpdated).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for a page without a job posting or livestream", async () => {
    await grant("indexing");
    mocks.publicFetch.mockResolvedValue(
      new Response(pageWith({ "@type": "Organization", name: "Example" })),
    );
    expect(
      await IndexingService.publish(owner, send(PAGE, "indexing")),
    ).toEqual({ status: "markup_removed" });
    expect(mocks.publishUrlUpdated).not.toHaveBeenCalled();
    expect(await attempts()).toMatchObject([{ result: "refused" }]);
  });

  it("sends nothing when the connected account isn't an owner", async () => {
    await grant("indexing");
    mocks.listSites.mockResolvedValue([
      { siteUrl: "sc-domain:example.com", permissionLevel: "siteFullUser" },
    ]);
    expect(await IndexingService.preflight(owner, PAGE)).toEqual({
      status: "not_owner",
    });
  });
});
