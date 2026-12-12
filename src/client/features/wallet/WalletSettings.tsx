import { CopyButton } from "@/client/components/CopyButton";
import { SectionHeader } from "@/client/components/PageHeader";
import { useEmbeddedWallet } from "@/client/features/wallet/useEmbeddedWallet";

/** Makes the person's wallet on their first visit after sign-in. */
export function EmbeddedWalletSetup() {
  useEmbeddedWallet();
  return null;
}

// shortcut: test mode has no card or bank top-ups (Openfort funding is
// mainnet only); the faucet gives test USDC on Base Sepolia.
const FAUCET_URL = "https://faucet.circle.com/";

export function WalletSettings() {
  const wallet = useEmbeddedWallet();

  return (
    <section className="space-y-3">
      <SectionHeader title="Your wallet" />
      <p className="text-sm text-muted-foreground">
        Made for you at sign-in, with no seed phrase to keep.
      </p>
      {wallet.isPending ? (
        <p className="text-sm text-muted-foreground">Setting up your wallet…</p>
      ) : wallet.isError ? (
        <p className="text-sm text-destructive">
          We couldn't open your wallet. Reload the page to try again.
        </p>
      ) : (
        <div className="grid gap-2">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded bg-muted px-2.5 py-2 font-mono text-xs">
              {wallet.data}
            </code>
            <CopyButton
              value={wallet.data}
              successMessage="Wallet address copied"
              label="Copy wallet address"
              variant="ghost"
              size="icon-sm"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Base Sepolia test network. Add test USDC from the{" "}
            <a
              href={FAUCET_URL}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2"
            >
              Circle faucet
            </a>
            .
          </p>
        </div>
      )}
    </section>
  );
}
