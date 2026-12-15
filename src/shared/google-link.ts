/**
 * Query param the Google OAuth callback appends (next to `error`) when it
 * bounces a failed connect back to the page that started it, so the client can
 * tell a Search Console or Analytics link failure apart from any other `error`
 * param. Its value is the provider key.
 */
export const GOOGLE_LINK_ERROR_PARAM = "google_link_error";

export type GoogleLinkProvider = "gsc" | "ga4";

/** Every OAuth data link this app makes: the Google ones plus Bing. They share
 *  the state store and the error marker above. */
export type DataLinkProvider = GoogleLinkProvider | "bing";
