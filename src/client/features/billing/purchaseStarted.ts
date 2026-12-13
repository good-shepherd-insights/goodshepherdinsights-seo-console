export type PurchaseKind = "plan" | "sam";

const key = (kind: PurchaseKind) => `purchase-started:${kind}`;

/** Call just before sending this browser to checkout. */
export function markPurchaseStarted(kind: PurchaseKind) {
  sessionStorage.setItem(key(kind), "1");
}

/** Whether this browser session started that checkout; forgets it either way. */
export function takePurchaseStarted(kind: PurchaseKind) {
  const started = sessionStorage.getItem(key(kind)) !== null;
  sessionStorage.removeItem(key(kind));
  return started;
}
