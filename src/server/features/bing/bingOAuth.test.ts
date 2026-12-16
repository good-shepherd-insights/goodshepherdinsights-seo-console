import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type * as OAuthModule from "./bingOAuth";
import type * as RepositoryModule from "./BingConnectionRepository";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn<typeof fetch>(),
  resolveUserContextFromHeaders: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@tanstack/react-start/server", () => ({
  setCookie: mocks.setCookie,
}));
vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    $context: Promise.resolve({
      options: { account: { encryptOAuthTokens: false } },
      secretConfig: "secret",
    }),
  }),
}));
vi.mock("@/middleware/ensure-user/resolve", () => ({
  resolveUserContextFromHeaders: mocks.resolveUserContextFromHeaders,
}));
vi.mock("@/server/lib/runtime-env", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOptionalEnvValue: (name: string) =>
    Promise.resolve(
      (
        {
          BING_CLIENT_ID: "bing-id",
          BING_CLIENT_SECRET: "bing-secret",
        } as Record<string, string>
      )[name],
    ),
}));
vi.mock("@/server/features/google/connectorIsMember", () => ({
  connectorIsMember: () => Promise.resolve(undefined),
}));

// The state row (delete ... returning) and the grant upsert need real SQL, so
// the modules load after @/db points at a libsql file, as googleOAuth.test.ts.
let client: Client;
let oauth: typeof OAuthModule;
let repository: typeof RepositoryModule.BingConnectionRepository;
const directory = mkdtempSync(join(tmpdir(), "bing-oauth-"));
const origin = "http://localhost:3001";
const back = `${origin}/p/project-1/settings/integrations`;

beforeAll(async () => {
  client = createClient({ url: `file:${join(directory, "test.db")}` });
  vi.doMock("@/db", () => ({ db: drizzle(client) }));
  await client.executeMultiple(
    readFileSync("drizzle/sqlite/0003_light_sage.sql", "utf8")
      .split("--> statement-breakpoint")
      .filter((sql) => sql.includes("CREATE TABLE `verification`"))
      .join("\n"),
  );
  // No migration exists yet for this table; the columns match the schema.
  await client.executeMultiple(`CREATE TABLE bing_connections (
    id text PRIMARY KEY, project_id text NOT NULL, organization_id text NOT NULL,
    site_url text, connected_by_user_id text NOT NULL, access_token text NOT NULL,
    refresh_token text, access_token_expires_at text NOT NULL,
    created_at text NOT NULL DEFAULT (current_timestamp),
    updated_at text NOT NULL DEFAULT (current_timestamp));
    CREATE UNIQUE INDEX bing_connections_project_idx ON bing_connections (project_id);`);
  oauth = await import("./bingOAuth");
  repository = (await import("./BingConnectionRepository"))
    .BingConnectionRepository;
});

afterAll(() => {
  client.close();
  rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
});

beforeEach(async () => {
  await client.executeMultiple(
    "DELETE FROM verification; DELETE FROM bing_connections;",
  );
  vi.stubGlobal("fetch", mocks.fetch);
});

async function startState() {
  const url = new URL(
    await oauth.createBingAuthorizationUrl({
      userId: "user-1",
      projectId: "project-1",
      organizationId: "org-1",
      callbackURL: back,
      publicOrigin: origin,
    }),
  );
  const state = url.searchParams.get("state")!;
  expect(mocks.setCookie).toHaveBeenCalledWith(
    "bing_oauth_state",
    state,
    expect.objectContaining({
      httpOnly: true,
      path: "/api/bing/oauth/callback",
    }),
  );
  return state;
}

function callback(state: string, asUserId: string) {
  mocks.resolveUserContextFromHeaders.mockResolvedValue({ userId: asUserId });
  const url = new URL("/api/bing/oauth/callback", origin);
  // Bing returns only the code; the state comes back in our cookie.
  url.searchParams.set("code", "code-1");
  return oauth.handleBingOAuthCallbackRequest(
    new Request(url, { headers: { cookie: `bing_oauth_state=${state}` } }),
  );
}

const json = (body: object) =>
  new Response(JSON.stringify(body), { status: 200 });

async function rows() {
  const result = await client.execute(
    "SELECT project_id, connected_by_user_id, access_token, refresh_token FROM bing_connections",
  );
  return result.rows.map((row) => ({ ...row }));
}

describe("Bing OAuth", () => {
  it("saves the grant for the project the consent started from", async () => {
    mocks.fetch.mockResolvedValue(
      json({ access_token: "a1", refresh_token: "r1", expires_in: 3599 }),
    );
    const response = await callback(await startState(), "user-1");
    expect(response.headers.get("Location")).toBe(
      "/p/project-1/settings/integrations",
    );
    const body = mocks.fetch.mock.calls[0][1]?.body;
    if (!(body instanceof URLSearchParams)) throw new Error("form body");
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("redirect_uri")).toBe(`${origin}/api/bing/oauth/callback`);
    expect(await rows()).toEqual([
      {
        project_id: "project-1",
        connected_by_user_id: "user-1",
        access_token: "a1",
        refresh_token: "r1",
      },
    ]);
  });

  it("rejects a state from another session, and burns it", async () => {
    const state = await startState();
    const stolen = await callback(state, "user-2");
    expect(stolen.headers.get("Location")).toBe(
      "/auth-error?error=state_mismatch",
    );
    const retry = await callback(state, "user-1");
    expect(retry.headers.get("Location")).toBe(
      "/auth-error?error=state_mismatch",
    );
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
  });

  it("refreshes an expired token and keeps the refresh token Bing did not rotate", async () => {
    mocks.fetch.mockResolvedValue(
      json({ access_token: "new", expires_in: 3599 }),
    );
    const connection = await expiredConnection();

    expect(await oauth.getBingAccessToken(connection)).toBe("new");
    const body = mocks.fetch.mock.calls[0][1]?.body;
    if (!(body instanceof URLSearchParams)) throw new Error("form body");
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("r1");
    expect(await rows()).toMatchObject([
      { access_token: "new", refresh_token: "r1" },
    ]);
  });

  it("asks for a reconnect when Bing refuses the refresh", async () => {
    mocks.fetch.mockResolvedValue(new Response("{}", { status: 400 }));
    const connection = await expiredConnection();
    await expect(oauth.getBingAccessToken(connection)).rejects.toBeInstanceOf(
      oauth.BingReconnectError,
    );
  });
});

async function expiredConnection() {
  await client.execute(
    "INSERT INTO bing_connections (id, project_id, organization_id, connected_by_user_id, access_token, refresh_token, access_token_expires_at) VALUES ('c1', 'project-1', 'org-1', 'user-1', 'old', 'r1', '2020-01-01T00:00:00.000Z')",
  );
  const connection = await repository.getByProjectId("project-1");
  if (!connection) throw new Error("no connection");
  return connection;
}
