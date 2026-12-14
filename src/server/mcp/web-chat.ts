import { safeHostname } from "@/shared/safe-url";

// The chat app on the web an agent runs in, if any. Client names are
// self-reported; the redirect address is where the authorization code goes.
// Agents on the user's computer redirect to localhost or an app scheme.
export function getWebChat(redirectUris: string[]) {
  const hosts = redirectUris.map(safeHostname);
  if (hosts.includes("claude.ai") || hosts.includes("claude.com"))
    return "claude" as const;
  if (hosts.includes("chatgpt.com")) return "chatgpt" as const;
  return null;
}

/**
 * The web app an agent signs in from, by its redirect address: the chats
 * above, plus apps whose self-reported names are not documented.
 * - Gemini: https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-…
 * - Grok: https://grok.com/connectors-oauth-exchange-code/
 * - Perplexity: https://www.perplexity.ai/rest/connections/oauth_callback
 */
export function getWebApp(redirectUris: string[]) {
  const chat = getWebChat(redirectUris);
  if (chat) return chat;
  for (const value of redirectUris) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (url.protocol !== "https:") continue;
    const host = url.hostname.replace(/^www\./, "");
    if (
      /^oauth-redirect(-[a-z]+)?\.googleusercontent\.com$/.test(host) &&
      url.pathname.startsWith("/r/user_bound_custom-mcp")
    )
      return "gemini" as const;
    if (host === "grok.com") return "grok" as const;
    if (host === "perplexity.ai" || host.endsWith(".perplexity.ai"))
      return "perplexity" as const;
  }
  return null;
}
