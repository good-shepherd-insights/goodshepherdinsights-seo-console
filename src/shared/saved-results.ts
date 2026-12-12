/**
 * Sent by the app's Refresh: the server fetches the result again instead of
 * opening the saved copy, and skips cache entries written before the request.
 */
export const REFRESH_HEADER = "x-refresh";

/**
 * Sent when a page opens a paid result: the server returns the saved copy, or
 * throws NOT_SAVED when there is none, and never fetches. Only a click fetches.
 */
export const SAVED_ONLY_HEADER = "x-saved-only";
