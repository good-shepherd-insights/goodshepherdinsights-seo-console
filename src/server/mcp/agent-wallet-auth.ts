import { PRODUCT_NAME } from "@/shared/branding";
import { encodePaymentRequiredHeader } from "@x402/core/http";
import type { PaymentRequirements } from "@x402/core/types";
import {
  buildSIWxSchema,
  parseSIWxHeader,
  validateSIWxMessage,
  verifySIWxSignature,
} from "@x402/extensions/sign-in-with-x";
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";
import { getHostedBaseUrl } from "@/lib/auth";
import { AgentWalletRepository } from "@/server/features/agent-wallets/AgentWalletRepository";
import { credentialProps } from "@/server/mcp/api-key-auth";
import type { McpProps } from "@/server/mcp/context";
import { X402_NETWORK } from "@/server/x402/config";

// Agent sign-in without a stored secret: the agent signs a Sign-In-With-X
// (CAIP-122) message with its wallet on each request, and the address must be
// one a person approved in Settings (agent_wallets). The signature is bound to
// our origin, at most 5 minutes old and single-use.

export function getAgentWalletProof(request: Request) {
  return request.headers.get("SIGN-IN-WITH-X");
}

// Smart wallets (Openfort's included) sign through EIP-1271 / EIP-6492.
const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

/**
 * A 402 that tells x402 clients (wrapFetchWithSIWx) how to sign in, and, with
 * `accepts`, what paying for this call costs. A body for everyone else.
 */
export function signInChallenge(
  request: Request,
  body: { error: string; error_description: string },
  accepts: PaymentRequirements[] = [],
) {
  const origin = new URL(getHostedBaseUrl());
  const resource = new URL(new URL(request.url).pathname, origin).toString();
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const paymentRequired = {
    x402Version: 2,
    error: body.error_description,
    resource: { url: resource },
    accepts,
    extensions: {
      "sign-in-with-x": {
        info: {
          domain: origin.host,
          uri: resource,
          version: "1",
          nonce,
          issuedAt: new Date().toISOString(),
          resources: [resource],
          statement: `Sign in to ${PRODUCT_NAME} as an approved agent wallet.`,
        },
        supportedChains: [{ chainId: X402_NETWORK, type: "eip191" }],
        schema: buildSIWxSchema(),
      },
    },
  };
  return Response.json(body, {
    status: 402,
    headers: {
      "PAYMENT-REQUIRED": encodePaymentRequiredHeader(paymentRequired),
    },
  });
}

function refusal(status: number, description: string) {
  return Response.json(
    { error: "invalid_agent_signature", error_description: description },
    { status },
  );
}

/** The approved agent wallet behind a signed request, as its person's props. */
export async function authenticateAgentWallet(
  proof: string,
  request: Request,
  env: unknown,
): Promise<McpProps | Response> {
  let payload;
  try {
    payload = parseSIWxHeader(proof);
  } catch {
    return refusal(401, "The sign-in header is malformed.");
  }
  if (payload.chainId !== X402_NETWORK) {
    return refusal(401, `Sign in on ${X402_NETWORK}.`);
  }
  const validation = await validateSIWxMessage(
    payload,
    new URL(getHostedBaseUrl()),
  );
  if (!validation.isValid) {
    return refusal(401, validation.invalidMessage ?? "Sign-in expired.");
  }
  // The library checks only the origin: bind the signature to this endpoint.
  if (new URL(payload.uri).pathname !== new URL(request.url).pathname) {
    return refusal(401, "The signature is for another endpoint.");
  }
  // Before any signature work, so strangers can't drive chain reads.
  const wallet = await AgentWalletRepository.getByAddress(payload.address);
  if (!wallet) {
    return refusal(401, "This wallet isn't approved. Add it in Settings.");
  }
  // A plain key checks offline; only a smart wallet costs a chain read.
  let verification = await verifySIWxSignature(payload);
  if (!verification.isValid) {
    verification = await verifySIWxSignature(payload, {
      evmVerifier: publicClient.verifyMessage,
    });
  }
  if (!verification.isValid) {
    return refusal(401, "The signature doesn't match the address.");
  }
  if (wallet.expiresAt && Date.parse(wallet.expiresAt) <= Date.now()) {
    return refusal(401, "This agent's approval has ended.");
  }
  // Last, so a refused request does not burn the nonce of a good one.
  if (!(await AgentWalletRepository.useNonce(payload.nonce, new Date()))) {
    return refusal(401, "This signature was already used.");
  }

  const props = await credentialProps(
    {
      userId: wallet.userId,
      organizationId: wallet.organizationId,
      projectId: wallet.projectId,
      clientId: "agent_wallet",
      agentWalletId: wallet.id,
    },
    request,
    env,
  );
  if (props instanceof Response) return props;
  await AgentWalletRepository.setLastUsedAt(
    wallet.id,
    new Date().toISOString(),
  );
  return props;
}
