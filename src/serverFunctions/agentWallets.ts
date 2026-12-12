import { createServerFn } from "@tanstack/react-start";
import {
  AgentWalletService,
  agentWalletIdSchema,
  createAgentWalletSchema,
  renameAgentWalletSchema,
} from "@/server/features/agent-wallets/AgentWalletService";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";

// Agent wallets a person approved in Settings (see AgentWalletService).

export const listAgentWallets = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedContext)
  .handler(({ context }) =>
    AgentWalletService.listAgentWallets(context.userId),
  );

export const createAgentWallet = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(createAgentWalletSchema)
  .handler(({ data, context }) =>
    AgentWalletService.createAgentWallet(context, data),
  );

export const renameAgentWallet = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(renameAgentWalletSchema)
  .handler(({ data, context }) =>
    AgentWalletService.renameAgentWallet(context.userId, data),
  );

export const removeAgentWallet = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(agentWalletIdSchema)
  .handler(({ data, context }) =>
    AgentWalletService.removeAgentWallet(context.userId, data),
  );
