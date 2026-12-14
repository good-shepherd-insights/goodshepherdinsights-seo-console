import { charge } from "@/server/billing/charge";
import type { BillingCustomerContext } from "@/server/billing/subscription";
import type { CreditFeature } from "@/shared/billing-credit-features";
import type { PaidAction } from "@/shared/prices";

/**
 * Runs paid research under one hold of the action's quote, then charges once
 * the lower of the quote and the provider USD the work reported through
 * `spend`. A failed run is released, never charged. Self-hosted research is
 * not metered.
 */
export async function chargeResearch<T>(
  customer: BillingCustomerContext,
  action: PaidAction<undefined>,
  options: { detail: string; creditFeature?: CreditFeature },
  work: (spend: (costUsd: number) => void) => Promise<T>,
): Promise<T> {
  let costUsd = 0;
  return charge(
    customer,
    action,
    undefined,
    async () => {
      const data = await work((usd) => {
        costUsd += usd;
      });
      return { data, billing: { costUsd } };
    },
    options,
  );
}
