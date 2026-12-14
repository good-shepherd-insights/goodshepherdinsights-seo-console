import { createServerFn } from "@tanstack/react-start";
import { createWalletEncryptionSession } from "@/server/openfort/encryption-session";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";

/** A one-time session that lets the signed-in person's browser recover their wallet. */
export const getWalletEncryptionSession = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .handler(() => createWalletEncryptionSession());
