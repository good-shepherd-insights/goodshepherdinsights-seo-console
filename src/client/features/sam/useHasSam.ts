import { useQuery } from "@tanstack/react-query";
import { billingAccountQueryOptions } from "@/client/features/billing/billingAccountQuery";
import { isHostedClientAuthMode } from "@/lib/auth-mode";

/**
 * Whether the organization has the SAM add-on: undefined while it loads.
 * Self-hosted apps have no billing, so SAM is always on there. The server
 * still refuses a message without SAM credits; this only picks the screen.
 */
export function useHasSam(): boolean | undefined {
  const hosted = isHostedClientAuthMode();
  const { data, isError } = useQuery({
    ...billingAccountQueryOptions(),
    enabled: hosted,
  });
  // Billing down: let SAM's own 402 answer rather than hang on a spinner.
  if (!hosted || isError) return true;
  return data?.hasSamAddon;
}
