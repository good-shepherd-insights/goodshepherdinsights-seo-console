import { env } from "cloudflare:workers";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";

// Automatic recovery for the person's Openfort embedded wallet: Shield holds
// one share of the wallet's key, encrypted with our project's encryption
// share. A one-time session lets the browser decrypt it without ever seeing
// that share or the Shield secret.

const sessionSchema = z.object({ session_id: z.string().min(1) });

// shortcut: no per-user rate limit; a signed-in script could spend the
// project's Shield quota. Add the MCP_RATE_LIMIT-style binding before launch.
export async function createWalletEncryptionSession() {
  const apiKey = env.SHIELD_PUBLISHABLE_KEY?.trim();
  const secret = env.SHIELD_SECRET_KEY?.trim();
  const share = env.SHIELD_ENCRYPTION_SHARE?.trim();
  if (!apiKey || !secret || !share) {
    throw new AppError("NOT_FOUND", "Wallets aren't set up on this server.");
  }
  const response = await fetch(
    "https://shield.openfort.io/project/encryption-session",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "x-api-secret": secret,
      },
      body: JSON.stringify({ encryption_part: share }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    console.error("openfort.encryption-session failed:", response.status);
    throw new AppError("UPSTREAM_UNAVAILABLE");
  }
  return sessionSchema.parse(await response.json()).session_id;
}
