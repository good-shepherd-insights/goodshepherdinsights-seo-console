import type { listAgentConnections } from "@/serverFunctions/mcp-connections";
import { PRODUCT_NAME } from "@/shared/branding";

type AgentConnections = Awaited<ReturnType<typeof listAgentConnections>>;
/** A live grant or a past sign-in: both carry what an agent is matched on. */
type Connection = Pick<
  AgentConnections["connections"][number] | AgentConnections["ended"][number],
  "clientName" | "webChat" | "webApp"
>;

/**
 * How one agent adds our MCP server. "link" opens the agent's own install
 * screen filled in, "command" is run in a terminal, "steps" are followed in
 * the agent's settings.
 */
export type Agent = {
  name: string;
  note: string;
  /** Its logo, drawn on a tile of its brand color. */
  logo: { src: string; background: string; size: number };
  matches: (connection: Connection) => boolean;
  /** What to copy when adding it by hand. */
  code: string;
} & (
  | { kind: "link"; href: string }
  | { kind: "command" }
  | { kind: "steps"; href: string; steps: string[] }
);

/** Agents name themselves when they register. */
const named = (pattern: RegExp) => (connection: Connection) =>
  pattern.test(connection.clientName);

/**
 * A web app is known by where it sends the sign-in back to; its self-reported
 * name is the fallback.
 */
const webApp =
  (app: NonNullable<Connection["webApp"]>, pattern: RegExp) =>
  (connection: Connection) =>
    connection.webApp === app || pattern.test(connection.clientName);

const base64 = (value: object) => btoa(JSON.stringify(value));

export function getAgents(mcpUrl: string): Agent[] {
  const id = PRODUCT_NAME.toLowerCase().replaceAll(" ", "-");
  return [
    {
      name: "Claude",
      logo: {
        src: "/images/agents/claude.svg",
        background: "#f0eee6",
        size: 28,
      },
      note: "Opens Claude. On a team plan, an owner adds it.",
      kind: "link",
      href: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(PRODUCT_NAME)}&connectorUrl=${encodeURIComponent(mcpUrl)}`,
      code: mcpUrl,
      matches: ({ webChat }) => webChat === "claude",
    },
    {
      name: "Claude Code",
      logo: {
        src: "/images/agents/claude-code.svg",
        background: "#1f1e1d",
        size: 30,
      },
      note: "Run one command in your terminal.",
      kind: "command",
      code: `claude mcp add --transport http --scope user ${id} ${mcpUrl}`,
      matches: named(/claude code/i),
    },
    {
      name: "Cursor",
      logo: {
        src: "/images/agents/cursor.svg",
        background: "#000",
        size: 28,
      },
      note: "Opens Cursor.",
      kind: "link",
      href: `cursor://anysphere.cursor-deeplink/mcp/install?name=${id}&config=${encodeURIComponent(base64({ url: mcpUrl }))}`,
      code: mcpUrl,
      matches: named(/cursor/i),
    },
    {
      name: "Hermes",
      logo: {
        src: "/images/agents/hermes.svg",
        background: "#fff",
        size: 34,
      },
      note: "Opens the Hermes desktop app.",
      kind: "link",
      href: `hermes://mcp/install?name=${id}&config=${base64({
        url: mcpUrl,
        auth: "oauth",
      })
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "")}`,
      code: `hermes mcp add ${id} --url ${mcpUrl} --auth oauth`,
      matches: named(/hermes/i),
    },
    {
      name: "VS Code",
      logo: {
        src: "/images/agents/vscode.svg",
        background: "#fff",
        size: 28,
      },
      note: "Opens VS Code.",
      kind: "link",
      href: `vscode:mcp/install?${encodeURIComponent(
        JSON.stringify({ name: id, type: "http", url: mcpUrl }),
      )}`,
      code: mcpUrl,
      matches: named(/visual studio code|vs ?code/i),
    },
    {
      name: "Codex",
      logo: {
        src: "/images/agents/codex.svg",
        background: "#fff",
        size: 40,
      },
      note: "Run one command in your terminal.",
      kind: "command",
      code: `codex mcp add ${id} --url ${mcpUrl}`,
      matches: named(/codex/i),
    },
    {
      name: "ChatGPT",
      logo: {
        src: "/images/agents/chatgpt.svg",
        background: "#fff",
        size: 28,
      },
      note: "Business and Enterprise plans. Pro can read only. On Business, an admin or owner adds it.",
      kind: "steps",
      href: "https://chatgpt.com/plugins",
      steps: [
        "Open Plugins, press + and choose Add custom MCP server.",
        `Name it ${PRODUCT_NAME}, paste the address and choose OAuth.`,
        "Tick the box to accept the risk warning, then press Create as a plugin.",
        "Press Install, then sign in.",
      ],
      code: mcpUrl,
      matches: ({ webChat }) => webChat === "chatgpt",
    },
    {
      name: "Gemini",
      logo: {
        src: "/images/agents/gemini.svg",
        background: "#fff",
        size: 30,
      },
      note: "Paste our address. US personal accounts, 18 and over.",
      kind: "steps",
      href: "https://gemini.google.com",
      steps: [
        "Open Settings, Connected Apps, Custom apps.",
        "Paste the address and sign in.",
      ],
      code: mcpUrl,
      matches: webApp("gemini", /gemini/i),
    },
    {
      name: "Grok",
      logo: {
        src: "/images/agents/grok.svg",
        background: "#000",
        size: 28,
      },
      note: "Paste our address.",
      kind: "steps",
      href: "https://grok.com/connectors",
      steps: [
        "Press New Connector, then Custom.",
        "Paste the address and sign in.",
      ],
      code: mcpUrl,
      matches: webApp("grok", /grok/i),
    },
    {
      name: "Perplexity",
      logo: {
        src: "/images/agents/perplexity.svg",
        background: "#091717",
        size: 28,
      },
      note: "Paste our address.",
      kind: "steps",
      href: "https://www.perplexity.ai",
      steps: [
        "Open Plugins, Add custom, Add MCP connector, Remote.",
        "Paste the address and sign in.",
      ],
      code: mcpUrl,
      matches: webApp("perplexity", /perplexity/i),
    },
  ];
}
