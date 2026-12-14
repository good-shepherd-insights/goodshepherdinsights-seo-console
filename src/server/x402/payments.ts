import { env } from "cloudflare:workers";
import {
  decodePaymentSignatureHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { isUptoPermit2Payload } from "@x402/evm";
import { UptoEvmScheme } from "@x402/evm/upto/server";
import { AgentWalletRepository } from "@/server/features/agent-wallets/AgentWalletRepository";
import { signInChallenge } from "@/server/mcp/agent-wallet-auth";
import {
  X402_FACILITATOR_URL,
  X402_MAX_USD,
  X402_NETWORK,
} from "@/server/x402/config";

// Pay-as-you-go for callers whose organization has no plan or credits left:
// the call is refused with a quote, the caller retries with a signed payment
// of up to X402_MAX_USD, and only what the call used is settled. Plan and
// credit users never see this: their calls bill Autumn credits as before.

const server = new x402ResourceServer(
  new HTTPFacilitatorClient({ url: X402_FACILITATOR_URL }),
).register(X402_NETWORK, new UptoEvmScheme());
let ready: Promise<void> | undefined;

function payTo() {
  return env.X402_PAY_TO?.trim() || null;
}

export const isPayAsYouGoEnabled = () => payTo() !== null;

async function requirements(): Promise<PaymentRequirements> {
  // Retried on the next call if the facilitator was unreachable.
  ready ??= server.initialize().catch((error: unknown) => {
    ready = undefined;
    throw error;
  });
  await ready;
  const [requirement] = await server.buildPaymentRequirements({
    scheme: "upto",
    network: X402_NETWORK,
    payTo: payTo() ?? "",
    price: `$${X402_MAX_USD}`,
    maxTimeoutSeconds: 300,
  });
  if (!requirement) throw new Error("x402: no payment requirements");
  return requirement;
}

/** The 402 that offers to run this call for a payment. */
export async function paymentQuote(
  request: Request,
  error: string,
  description: string,
) {
  return signInChallenge(request, { error, error_description: description }, [
    await requirements(),
  ]);
}

export type VerifiedPayment = {
  payload: PaymentPayload;
  requirements: PaymentRequirements;
};

/** The caller's signed payment, checked with the facilitator. */
export async function verifyPayment(
  request: Request,
  header: string,
): Promise<VerifiedPayment | Response> {
  let payload: PaymentPayload;
  try {
    payload = decodePaymentSignatureHeader(header);
  } catch {
    return paymentQuote(
      request,
      "invalid_payment",
      "The payment header is malformed.",
    );
  }
  const required = await requirements();
  const result = await server.verifyPayment(payload, required);
  if (!result.isValid) {
    return paymentQuote(
      request,
      "invalid_payment",
      `The payment was refused: ${result.invalidMessage ?? result.invalidReason ?? "invalid"}.`,
    );
  }
  // One call per payment: a second request with the same authorization would
  // run lookups that only the first can pay for. Keyed on the payer's Permit2
  // nonce, not the header text, which can be re-encoded. Used records are
  // kept 10 minutes, so an authorization may not live longer than that.
  if (!isUptoPermit2Payload(payload.payload)) {
    return paymentQuote(request, "invalid_payment", "Pay with Permit2 (upto).");
  }
  const { from, nonce, deadline } = payload.payload.permit2Authorization;
  if (Number(deadline) * 1000 > Date.now() + 10 * 60 * 1000) {
    return paymentQuote(
      request,
      "invalid_payment",
      "The payment must expire within 10 minutes.",
    );
  }
  const key = `x402:${from.toLowerCase()}:${BigInt(nonce)}`;
  if (!(await AgentWalletRepository.useNonce(key, new Date()))) {
    return paymentQuote(
      request,
      "invalid_payment",
      "This payment was already used.",
    );
  }
  return { payload, requirements: required };
}

/**
 * Charges what the call used. The header to send with the result, or null
 * when the charge failed (logged).
 */
export async function settlePayment(payment: VerifiedPayment, usd: number) {
  try {
    const settled = await server.settlePayment(
      payment.payload,
      payment.requirements,
      undefined,
      undefined,
      // Never past what the payer signed for.
      { amount: `$${Math.min(usd, X402_MAX_USD).toFixed(6)}` },
    );
    if (settled.success) return encodePaymentResponseHeader(settled);
    console.error("x402.settle refused:", settled.errorReason, settled.payer);
  } catch (error) {
    console.error("x402.settle failed:", error);
  }
  return null;
}
