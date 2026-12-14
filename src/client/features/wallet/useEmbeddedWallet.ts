import { useQuery } from "@tanstack/react-query";
import type { Openfort } from "@openfort/openfort-js";
import { authClient, useSession } from "@/lib/auth-client";
import { getWalletEncryptionSession } from "@/serverFunctions/embeddedWallet";

// Every signed-in person gets an Openfort embedded wallet, made on their first
// visit after sign-in: no seed phrase, recovered automatically on a new
// device. Openfort trusts our Better Auth session (third-party auth), so
// there is no second sign-in.

const PUBLISHABLE_KEY = import.meta.env.OPENFORT_PUBLISHABLE_KEY?.trim();
const SHIELD_KEY = import.meta.env.SHIELD_PUBLISHABLE_KEY?.trim();
// shortcut: test mode only, Base Sepolia; switch with X402_NETWORK at launch.
const CHAIN_ID = 84532;

let openfort: Promise<Openfort> | undefined;

/** One SDK per page, loaded only in the browser and only when needed. */
function loadOpenfort() {
  openfort ??= import("@openfort/openfort-js").then(
    async ({ Openfort, ThirdPartyOAuthProvider }) => {
      const sdk = new Openfort({
        baseConfiguration: { publishableKey: PUBLISHABLE_KEY ?? "" },
        shieldConfiguration: { shieldPublishableKey: SHIELD_KEY ?? "" },
        thirdPartyAuth: {
          provider: ThirdPartyOAuthProvider.BETTER_AUTH,
          getAccessToken: async () =>
            (await authClient.getSession()).data?.session.token ?? null,
        },
        disableTelemetry: true,
      });
      await sdk.waitForInitialization();
      return sdk;
    },
  );
  return openfort;
}

/** Creates the wallet the first time, recovers it after that. */
async function configureWallet() {
  const sdk = await loadOpenfort();
  const { RecoveryMethod } = await import("@openfort/openfort-js");
  const account = await sdk.embeddedWallet.configure({
    chainId: CHAIN_ID,
    recoveryParams: {
      recoveryMethod: RecoveryMethod.AUTOMATIC,
      encryptionSession: await getWalletEncryptionSession(),
    },
  });
  return account.address;
}

export const isEmbeddedWalletEnabled = Boolean(PUBLISHABLE_KEY && SHIELD_KEY);

/** The signed-in person's wallet address, made on first use. */
export function useEmbeddedWallet() {
  const userId = useSession().data?.user.id;
  return useQuery({
    queryKey: ["embeddedWallet", userId],
    queryFn: configureWallet,
    enabled: isEmbeddedWalletEnabled && Boolean(userId),
    staleTime: Infinity,
    // Each attempt mints an encryption session; a failure waits for a reload.
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });
}
