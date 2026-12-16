import { setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { resolveUserContextFromHeaders } from "@/middleware/ensure-user/resolve";
import { AppError } from "@/server/lib/errors";
import { responseForAppError } from "@/server/lib/http-errors";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import {
  getSafeCallbackPath,
  redirect,
  tokenCrypto,
} from "@/server/features/google/googleOAuth";
import {
  consumeState,
  createState,
} from "@/server/features/google/googleOAuthState";
import { GOOGLE_LINK_ERROR_PARAM } from "@/shared/google-link";
import {
  BingConnectionRepository,
  type BingConnection,
} from "./BingConnectionRepository";

/**
 * Bing Webmaster Tools OAuth 2.0, as Microsoft documents it
 * (learn.microsoft.com/bingwebmaster/oauth2): consent at /authorize, then a
 * form POST to /token for the code and for every refresh. Bing documents no
 * PKCE, so the single-use state nonce (googleOAuthState.ts) is the CSRF
 * check. Bing does not send `state` back (its page documents only code and
 * error), so the nonce rides in a short-lived cookie scoped to the callback. The grant is read-only and belongs to the project it was made for.
 */

const BING_AUTH_URL = "https://www.bing.com/webmasters/oauth/authorize";
const BING_TOKEN_URL = "https://www.bing.com/webmasters/oauth/token";
const BING_SCOPE = "webmaster.read";
const BING_CALLBACK_PATH = "/api/bing/oauth/callback";
const STATE_COOKIE = "bing_oauth_state";
// Refresh when the stored access token is within this many ms of expiry.
const ACCESS_TOKEN_SKEW_MS = 60_000;
const TOKEN_TIMEOUT_MS = 10_000;

const bingTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.coerce.number().optional(),
  refresh_token: z.string().optional(),
});
type BingTokenResponse = z.infer<typeof bingTokenResponseSchema>;

/** Bing refused or lost the grant: the project has to connect again. */
export class BingReconnectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BingReconnectError";
  }
}

export async function getBingOAuthConfig() {
  const clientId = (await getOptionalEnvValue("BING_CLIENT_ID"))?.trim();
  const clientSecret = (
    await getOptionalEnvValue("BING_CLIENT_SECRET")
  )?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Bing's token endpoint; null when it rejects the grant. A slow endpoint
 *  rejects with a TimeoutError instead, which is not a revoked grant. */
async function fetchTokens(params: Record<string, string>) {
  const response = await fetch(BING_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });
  if (!response.ok) return null;
  return bingTokenResponseSchema.parse(await response.json());
}

function expiresAt(tokens: BingTokenResponse) {
  return new Date(
    Date.now() + (tokens.expires_in ?? 3600) * 1_000,
  ).toISOString();
}

export async function createBingAuthorizationUrl(input: {
  userId: string;
  projectId: string;
  organizationId: string;
  callbackURL: string;
  publicOrigin: string;
}) {
  const config = await getBingOAuthConfig();
  if (!config) {
    throw new AppError(
      "AUTH_CONFIG_MISSING",
      "Bing is not configured. Set BING_CLIENT_ID and BING_CLIENT_SECRET.",
    );
  }
  const state = await createState({
    provider: "bing",
    userId: input.userId,
    projectId: input.projectId,
    organizationId: input.organizationId,
    callbackPath: getSafeCallbackPath(input.callbackURL, input.publicOrigin),
  });
  const url = new URL(BING_AUTH_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set(
    "redirect_uri",
    `${input.publicOrigin}${BING_CALLBACK_PATH}`,
  );
  url.searchParams.set("scope", BING_SCOPE);
  url.searchParams.set("state", state);
  setCookie(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: BING_CALLBACK_PATH,
    maxAge: 600,
  });
  return url.toString();
}

async function handleBingOAuthCallback(input: {
  request: Request;
  userId: string;
  publicOrigin: string;
}) {
  const config = await getBingOAuthConfig();
  if (!config) {
    throw new AppError("AUTH_CONFIG_MISSING", "Bing OAuth is not configured.");
  }
  const url = new URL(input.request.url);
  // Consumed before the user check so a state presented by the wrong session
  // is burned rather than left for a second attempt.
  const cookieState =
    input.request.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((part) => part.startsWith(`${STATE_COOKIE}=`))
      ?.slice(STATE_COOKIE.length + 1) ?? null;
  // If Bing ever does echo state, it has to be the same nonce.
  const echoed = url.searchParams.get("state");
  const state = await consumeState({
    state: echoed && echoed !== cookieState ? null : cookieState,
    provider: "bing",
  });
  if (
    !state ||
    state.userId !== input.userId ||
    !state.projectId ||
    !state.organizationId
  ) {
    return redirect("/auth-error?error=state_mismatch");
  }
  const fail = (code: string) => {
    const back = new URL(state.callbackPath, input.publicOrigin);
    back.searchParams.set(GOOGLE_LINK_ERROR_PARAM, "bing");
    back.searchParams.set("error", code);
    return redirect(`${back.pathname}${back.search}${back.hash}`);
  };
  const bingError = url.searchParams.get("error");
  if (bingError) return fail(bingError);
  const code = url.searchParams.get("code");
  if (!code) return fail("missing_code");
  let tokens: BingTokenResponse | null;
  try {
    tokens = await fetchTokens({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: `${input.publicOrigin}${BING_CALLBACK_PATH}`,
    });
  } catch {
    return fail("oauth_code_verification_failed");
  }
  if (!tokens) return fail("oauth_code_verification_failed");
  try {
    const { encrypt } = await tokenCrypto();
    await BingConnectionRepository.saveGrant({
      projectId: state.projectId,
      organizationId: state.organizationId,
      connectedByUserId: input.userId,
      accessToken: await encrypt(tokens.access_token),
      refreshToken: tokens.refresh_token
        ? await encrypt(tokens.refresh_token)
        : null,
      accessTokenExpiresAt: expiresAt(tokens),
    });
  } catch (error) {
    console.error("bing.oauth.grant_save_failed", { error });
    return fail("connection_save_failed");
  }
  return redirect(state.callbackPath);
}

export async function handleBingOAuthCallbackRequest(request: Request) {
  try {
    const context = await resolveUserContextFromHeaders(request.headers);
    return await handleBingOAuthCallback({
      request,
      userId: context.userId,
      publicOrigin: getPublicOrigin(request),
    });
  } catch (error) {
    // The browser is mid-redirect from Bing: land on the error page.
    if (error instanceof AppError) {
      return redirect(`/auth-error?error=${error.code.toLowerCase()}`);
    }
    return responseForAppError(error, "Bing OAuth failed");
  }
}

/** A valid access token for the connection, refreshed and re-saved when it
 *  is about to expire. */
export async function getBingAccessToken(
  connection: BingConnection,
): Promise<string> {
  const { encrypt, decrypt } = await tokenCrypto();
  const expires = Date.parse(connection.accessTokenExpiresAt);
  if (expires - Date.now() > ACCESS_TOKEN_SKEW_MS) {
    return decrypt(connection.accessToken);
  }
  if (!connection.refreshToken) {
    throw new BingReconnectError("The Bing grant expired with no refresh.");
  }
  const config = await getBingOAuthConfig();
  if (!config) {
    throw new AppError("AUTH_CONFIG_MISSING", "Bing OAuth is not configured.");
  }
  const tokens = await fetchTokens({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: await decrypt(connection.refreshToken),
    // Microsoft's parameter table says authorization_code here, but its own
    // sample request and RFC 6749 section 6 say refresh_token.
    grant_type: "refresh_token",
  });
  if (!tokens) throw new BingReconnectError("Bing refused the refresh.");
  await BingConnectionRepository.updateTokens(connection.id, {
    accessToken: await encrypt(tokens.access_token),
    accessTokenExpiresAt: expiresAt(tokens),
    // Keep a rotated refresh token when Bing sends one.
    ...(tokens.refresh_token
      ? { refreshToken: await encrypt(tokens.refresh_token) }
      : {}),
  });
  return tokens.access_token;
}
