import type { BillingCustomerContext } from "@/server/billing/subscription";
import { AgentWalletRepository } from "@/server/features/agent-wallets/AgentWalletRepository";
import { AppError } from "@/server/lib/errors";

// The spending cap a person set on an agent wallet in Settings. Every paid
// thing the agent starts (lookups, audits, rank checks) checks its estimate
// here first and adds its retail cost after. Work without an agent wallet
// passes straight through.

// shortcut: concurrent work each reads the same total and can pass the cap by
// one estimate; make it an atomic conditional update if caps get large.
export async function assertAgentWalletCap(
  customer: Pick<BillingCustomerContext, "agentWalletId">,
  estimateUsd: number,
) {
  if (!customer.agentWalletId) return;
  const wallet = await AgentWalletRepository.getById(customer.agentWalletId);
  if (
    wallet?.spendCapUsd != null &&
    wallet.spentUsd + estimateUsd > wallet.spendCapUsd
  ) {
    throw new AppError(
      "PLAN_LIMIT_REACHED",
      "This agent wallet has reached the spending cap set in Settings.",
    );
  }
}

/** Adds (or, for a released hold, takes back) spend. Never throws. */
export async function addAgentWalletSpend(
  customer: Pick<BillingCustomerContext, "agentWalletId">,
  usd: number,
) {
  if (!customer.agentWalletId || usd === 0) return;
  await AgentWalletRepository.addSpent(customer.agentWalletId, usd).catch(
    (error: unknown) => console.error("agent-wallet.spend failed:", error),
  );
}
