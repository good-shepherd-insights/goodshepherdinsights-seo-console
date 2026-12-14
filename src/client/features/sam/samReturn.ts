// Buying SAM from a card's Analyze with SAM: Stripe sends the buyer back to
// that page with the card named in `samCard`, and adds `samStart` after a
// purchase (not a cancel) so the card's analysis starts.
export const SAM_CARD_PARAM = "samCard";
export const SAM_START_PARAM = "samStart";
// The question picked or typed before buying, so the analysis answers it.
export const SAM_QUESTION_PARAM = "samAsk";

/** This page, as a path, with `card` to come back to. Reads `window`: call it on click. */
export function samCardReturnPath(card: string, question?: string | null) {
  const url = new URL(window.location.href);
  url.searchParams.delete(SAM_START_PARAM);
  url.searchParams.delete("bought");
  url.searchParams.set(SAM_CARD_PARAM, card);
  // Checkout takes a return path of 2,000 characters at most.
  if (question)
    url.searchParams.set(SAM_QUESTION_PARAM, question.slice(0, 500));
  else url.searchParams.delete(SAM_QUESTION_PARAM);
  return url.pathname + url.search + url.hash;
}
