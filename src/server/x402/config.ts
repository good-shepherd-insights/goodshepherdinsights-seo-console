// shortcut: test mode only (Base Sepolia + the free x402.org facilitator); move to
// eip155:8453 and the CDP facilitator when pay-as-you-go goes live.
export const X402_NETWORK = "eip155:84532";
export const X402_FACILITATOR_URL = "https://x402.org/facilitator";
// The most one paid call may cost: the payer signs for this much and is
// charged only what the call used ("upto").
export const X402_MAX_USD = 2;
