/*
 * How to add the server to each MCP client: steps, the snippet to copy and an install link.
 */

export type InstallInput = {
  // Server URL with the selection path; shown as given.
  url: string;
  // Hosted: the client connects to the URL. Local: the package runs on the user's machine.
  surface: "hosted" | "local";
  // Hosted only: sign in through the browser, or send an API key.
  auth: "oauth" | "key";
  // Local only: each client starts the package (stdio), or clients connect to a local server by URL.
  run: "stdio" | "url";
  // Local only: start options, CLOUDINARY_URL, or (URL only) request headers.
  credentials: "flags" | "env" | "headers";
  // Package version, for the Claude Desktop extension download.
  version?: string;
};

export type ClientId =
  | "cursor"
  | "vscode"
  | "claude-code"
  | "claude-desktop"
  | "chatgpt"
  | "codex"
  | "gemini"
  | "other";

export type Client = {
  id: ClientId;
  label: string;
  // How it is added, in a few words.
  how: string;
  steps: string[];
  // Snippet to copy; a command, JSON or TOML.
  code: string;
  // One-click install link.
  link?: string;
  note?: string;
};

export const SERVER_NAME = "Cloudinary";
export const PACKAGE = "@cloudinary/mcp";
export const KEY_URL = "cloudinary://<api_key>:<api_secret>@<cloud_name>";
const CLI_NAME = "cloudinary";
const DEFAULT_PORT = "2718";
const LOCAL_HEADERS = { "api-key": "<api_key>", "api-secret": "<api_secret>", "cloud-name": "<cloud_name>" };
const FLAGS = [
  "--api-key",
  "<api_key>",
  "--api-secret",
  "<api_secret>",
  "--cloud-name",
  "<cloud_name>",
];

// Quotes a shell argument unless it is plain.
export function shellQuote(arg: string): string {
  return /^[\w@%+=:,./-]+$/.test(arg)
    ? arg
    : `'${arg.replaceAll("'", `'\\''`)}'`;
}

// A TOML inline table of strings.
function tomlTable(entries: Record<string, string>): string {
  return `{ ${
    Object.entries(entries).map(([k, v]) =>
      `${JSON.stringify(k)} = ${JSON.stringify(v)}`
    ).join(", ")
  } }`;
}

// Base64 of UTF-8 text, in the browser and in Node.
function base64(text: string): string {
  return btoa(
    Array.from(new TextEncoder().encode(text), (b) => String.fromCharCode(b))
      .join(""),
  );
}

// The selection part of a URL ("/mcp/core,fl_dynamic" gives "core,fl_dynamic").
function selectionOf(url: string): string {
  try {
    return new URL(url).pathname.match(/^\/mcp\/(.+)$/)?.[1] ?? "";
  } catch {
    return "";
  }
}

type Server =
  | { kind: "http"; url: string; headers?: Record<string, string> }
  | { kind: "stdio"; command: string; args: string[]; env?: Record<string, string> };

// The package started by the client, serving the URL's selection; none for the default.
function stdioOf(input: InstallInput): Server {
  const env = input.credentials === "env";
  const selection = selectionOf(input.url);
  return {
    kind: "stdio",
    command: "npx",
    args: ["-y", PACKAGE, "start", ...(selection ? ["--select", selection] : []), ...(env ? [] : FLAGS)],
    ...(env ? { env: { CLOUDINARY_URL: KEY_URL } } : {}),
  };
}

function serverOf(input: InstallInput): Server {
  if (input.surface === "local") {
    if (input.run === "stdio") return stdioOf(input);
    return { kind: "http", url: input.url, ...(input.credentials === "headers" ? { headers: LOCAL_HEADERS } : {}) };
  }
  return {
    kind: "http",
    url: input.url,
    ...(input.auth === "key" ? { headers: { "cloudinary-url": KEY_URL } } : {}),
  };
}

// The command that starts the local server clients connect to by URL; undefined when clients start the package.
export function serveCommand(input: InstallInput): string | undefined {
  if (input.surface !== "local" || input.run !== "url") return undefined;
  let port = "";
  try {
    port = new URL(input.url).port;
  } catch {
    // No port to pass on.
  }
  const words = [
    "npx",
    "-y",
    PACKAGE,
    "serve",
    ...(port && port !== DEFAULT_PORT ? ["--port", port] : []),
    ...(input.credentials === "flags" ? FLAGS : []),
  ];
  const env = input.credentials === "env" ? `CLOUDINARY_URL=${shellQuote(KEY_URL)} ` : "";
  return env + words.map(shellQuote).join(" ");
}

// The server entry as mcp.json-style clients write it.
function entry(server: Server, type?: boolean): Record<string, unknown> {
  if (server.kind === "http") {
    return { ...(type ? { type: "http" } : {}), url: server.url, ...(server.headers ? { headers: server.headers } : {}) };
  }
  return {
    ...(type ? { type: "stdio" } : {}),
    command: server.command,
    args: server.args,
    ...(server.env ? { env: server.env } : {}),
  };
}

function toml(server: Server): string {
  const head = `[mcp_servers.${SERVER_NAME}]`;
  if (server.kind === "http") {
    return [head, `url = ${JSON.stringify(server.url)}`, ...(server.headers ? [`http_headers = ${tomlTable(server.headers)}`] : [])].join("\n");
  }
  return [
    head,
    `command = ${JSON.stringify(server.command)}`,
    `args = ${JSON.stringify(server.args)}`,
    ...(server.env ? [`env = ${tomlTable(server.env)}`] : []),
  ].join("\n");
}

// "claude mcp add" or "gemini mcp add"; Gemini takes the command before "--", Claude Code after it.
function addCommand(cli: "claude" | "gemini", server: Server): string {
  const words = server.kind === "http"
    ? [cli, "mcp", "add", "--transport", "http", CLI_NAME, server.url, ...Object.entries(server.headers ?? {}).flatMap(([k, v]) => ["--header", `${k}: ${v}`])]
    : [
      cli,
      "mcp",
      "add",
      CLI_NAME,
      ...Object.entries(server.env ?? {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
      ...(cli === "gemini" ? [server.command, "--"] : ["--", server.command]),
      ...server.args,
    ];
  return words.map(shellQuote).join(" ");
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

// The Claude Desktop extension of a release.
export const mcpbUrl = (version: string) =>
  `https://github.com/cloudinary/mcp/releases/download/v${version}/mcp-server.mcpb`;

// Every client, in display order.
export function clients(input: InstallInput): Client[] {
  const server = serverOf(input);
  const stdio = server.kind === "stdio";
  const hosted = input.surface === "hosted";
  const key = hosted && input.auth === "key";
  const headers = server.kind === "http" && server.headers !== undefined;
  const mcpServers = json({ mcpServers: { [SERVER_NAME]: entry(server) } });
  const selection = stdio ? "" : selectionOf(input.url);
  const desktop = stdioOf({ ...input, credentials: input.credentials === "env" ? "env" : "flags" });
  const connector = (app: string, where: string): Pick<Client, "steps" | "code" | "note"> => ({
    steps: [`Open ${app} and go to ${where}.`, "Add a custom connector and paste the URL.", "Sign in with your Cloudinary account when asked."],
    code: input.url,
    ...(key ? { note: `${app} connectors sign in through the browser, so the API key does not apply here.` } : {}),
  });

  return [
    {
      id: "cursor",
      label: "Cursor",
      how: "One click",
      steps: ["Click Add to Cursor, or paste this into .cursor/mcp.json."],
      code: mcpServers,
      link: `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(base64(JSON.stringify(entry(server))))}`,
    },
    {
      id: "vscode",
      label: "VS Code",
      how: "One click",
      steps: ["Click Add to VS Code, or paste this into .vscode/mcp.json."],
      code: json({ servers: { [SERVER_NAME]: entry(server, true) } }),
      link: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: SERVER_NAME, ...entry(server, true) }))}`,
    },
    {
      id: "claude-code",
      label: "Claude Code",
      how: "One command",
      steps: ["Run this in a terminal."],
      code: addCommand("claude", server),
    },
    hosted
      ? { id: "claude-desktop", label: "Claude Desktop", how: "Connector", ...connector("Claude", "Settings, Connectors") }
      : {
        id: "claude-desktop",
        label: "Claude Desktop",
        how: input.version ? "Extension" : "Config file",
        steps: input.version
          ? ["Download the extension and open it in Claude Desktop, then enter your API key, secret and cloud name.", "Or add this to claude_desktop_config.json, then restart Claude."]
          : ["Add this to claude_desktop_config.json, then restart Claude."],
        code: json({ mcpServers: { [SERVER_NAME]: entry(desktop) } }),
        ...(input.version ? { link: mcpbUrl(input.version) } : {}),
        ...(input.version || !stdio
          ? {
            note: [
              ...(input.version ? ["The extension serves the default tools; for the tools chosen here, use the config file."] : []),
              ...(stdio ? [] : ["Claude Desktop starts its own copy from its config file, with the same tools."]),
            ].join(" "),
          }
          : {}),
      },
    {
      id: "chatgpt",
      label: "ChatGPT",
      how: "Desktop app",
      steps: [
        "In the ChatGPT desktop app, open Settings, then MCP servers, and select Add server.",
        server.kind === "stdio"
          ? `Enter ${SERVER_NAME}, choose STDIO, and enter the command: ${[server.command, ...server.args].join(" ")}.`
          : `Enter ${SERVER_NAME}, choose Streamable HTTP, and paste the URL.`,
        ...(stdio
          ? ["Or add this to ~/.codex/config.toml, which the desktop app shares with Codex."]
          : headers
          ? ["The credentials go in ~/.codex/config.toml, which the desktop app shares with Codex: add this there."]
          : hosted
          ? ["Select Authenticate and sign in with your Cloudinary account."]
          : []),
        "Save, then select Restart.",
      ],
      code: stdio || headers ? toml(server) : input.url,
      note: hosted
        ? "ChatGPT on the web does not read this configuration."
        : "ChatGPT on the web cannot reach a server on your machine.",
    },
    {
      id: "codex",
      label: "Codex",
      how: "Config file",
      steps: ["Add this to ~/.codex/config.toml."],
      code: toml(server),
    },
    {
      id: "gemini",
      label: "Gemini CLI",
      how: "One command",
      steps: ["Run this in a terminal."],
      code: addCommand("gemini", server),
    },
    {
      id: "other",
      label: "Other clients",
      how: "Paste config",
      steps: ["Paste this into the client's MCP configuration."],
      code: mcpServers,
      ...(selection
        ? { note: `For a client that cannot change the URL, send the selection as a header instead: cloudinary-select: ${selection}` }
        : {}),
    },
  ];
}
