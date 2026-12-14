import {
  createPublicClient,
  http,
  isAddress,
  isHex,
  verifyMessage,
} from "viem";
import { baseSepolia } from "viem/chains";
import { z } from "zod";
import { withTenant } from "@/db";
import { isUniqueViolation } from "@/db/isUniqueViolation";
import { AgentWalletRepository } from "@/server/features/agent-wallets/AgentWalletRepository";
import { ProjectService } from "@/server/features/projects/services/ProjectService";
import { AppError } from "@/server/lib/errors";
import { agentWalletApprovalMessage } from "@/shared/agent-wallets";

// Smart wallets (Openfort's included) prove control through EIP-1271/6492.
const publicClient = createPublicClient({
  chain: baseSepolia,
  transport: http(),
});

const DAY_MS = 24 * 60 * 60 * 1000;

export const createAgentWalletSchema = z.object({
  name: z.string().trim().min(1).max(32),
  address: z
    .string()
    .trim()
    .refine((value) => isAddress(value), "Enter a 0x wallet address"),
  projectId: z.string().min(1).nullable(),
  // ISO time, 1 to 365 days ahead; null = no end date.
  expiresAt: z.iso.datetime().nullable(),
  spendCapUsd: z.number().positive().max(10_000).nullable(),
  // The wallet's signature of agentWalletApprovalMessage: proof of control.
  signature: z
    .string()
    .trim()
    .refine((value) => isHex(value), "Paste the 0x signature"),
});

export const agentWalletIdSchema = z.object({ id: z.string().min(1) });
export const renameAgentWalletSchema = agentWalletIdSchema.extend({
  name: z.string().trim().min(1).max(32),
});

type Access = { userId: string; organizationId: string; role: string };

async function listAgentWallets(userId: string) {
  return AgentWalletRepository.listForUser(userId);
}

async function createAgentWallet(
  access: Access,
  input: z.infer<typeof createAgentWalletSchema>,
) {
  const { projectId, expiresAt } = input;
  const proof = {
    address: input.address,
    message: agentWalletApprovalMessage(access.userId),
    signature: input.signature,
  };
  // A plain key checks offline; only a smart wallet costs a chain read.
  const signed =
    (await verifyMessage(proof).catch(() => false)) ||
    (await publicClient.verifyMessage(proof).catch(() => false));
  if (!signed) {
    throw new AppError(
      "VALIDATION_ERROR",
      "That signature isn't from this wallet, or it signed a different message.",
    );
  }
  if (projectId) {
    // Only a project this person can open.
    const project = await withTenant(access, () =>
      ProjectService.getAccessibleProject(access, projectId),
    );
    if (!project) throw new AppError("NOT_FOUND");
  }
  if (expiresAt) {
    const ahead = Date.parse(expiresAt) - Date.now();
    if (ahead < DAY_MS || ahead > 366 * DAY_MS) {
      throw new AppError("VALIDATION_ERROR", "Pick an end date within a year.");
    }
  }
  try {
    await AgentWalletRepository.insert({
      id: crypto.randomUUID(),
      userId: access.userId,
      organizationId: access.organizationId,
      projectId,
      name: input.name,
      address: input.address.toLowerCase(),
      spendCapUsd: input.spendCapUsd,
      expiresAt,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("CONFLICT", "This wallet is already approved.");
    }
    throw error;
  }
}

export const AgentWalletService = {
  listAgentWallets,
  createAgentWallet,
  renameAgentWallet: (
    userId: string,
    input: z.infer<typeof renameAgentWalletSchema>,
  ) => AgentWalletRepository.rename(userId, input.id, input.name),
  removeAgentWallet: (
    userId: string,
    input: z.infer<typeof agentWalletIdSchema>,
  ) => AgentWalletRepository.remove(userId, input.id),
} as const;
