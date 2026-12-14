import { PRODUCT_NAME } from "@/shared/branding";

/**
 * What an agent's wallet signs to be approved: proof the person adding the
 * address controls it, bound to that person so the signature can't be reused
 * to approve the wallet for anyone else.
 */
export function agentWalletApprovalMessage(userId: string) {
  return `Approve this wallet as an agent of ${PRODUCT_NAME} user ${userId}.`;
}
