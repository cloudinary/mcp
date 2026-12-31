/*
 * Opens a server in memory, the way each kind of client and deployment does. Nothing reaches the network.
 */

import { createMcpHandler, InMemoryTransport, type McpServer } from "@modelcontextprotocol/server";
import { CloudinaryCore } from "../../src/core.ts";
import { HTTPClient } from "../../src/lib/http.ts";
import { resetEnv } from "../../src/lib/env.ts";
import { MCP_APPS, type McpApp } from "../../src/mcp-server/apps/config.ts";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { createPolicy, createServerForRequest } from "../../src/mcp-server/selection/server.ts";
import { createRegisterTool, type MCPToolAnnotationFilter } from "../../src/mcp-server/tools.ts";

export type SignIn = "key" | "oauth" | "none";
// What the client says about MCP Apps: it shows them, it does not, or the request does not tell.
export type Views = "yes" | "no" | "unknown";

export type Tool = {
  name: string;
  description: string;
  inputSchema: { properties?: Record<string, { description?: string }> };
  _meta?: { ui?: { resourceUri?: string; visibility?: string[] } };
};
export type Result = { isError?: boolean; content: { type: string; text: string }[]; _meta?: Record<string, unknown> };

export type Options = {
  path?: string;
  hosted?: boolean;
  signIn?: SignIn;
  views?: Views;
  apps?: McpApp[];
  // What a deployment that builds a server for each request remembers of the client.
  clientShowsApps?: boolean;
  // Applied when a tool is registered, not by the selection.
  filter?: MCPToolAnnotationFilter;
  // Leaves the server without a client, as when tools are listed before sign-in.
  noClient?: boolean;
  // Settings of the environment, on top of a clean one.
  env?: Record<string, string>;
  serverURL?: string;
  region?: "api" | "api-eu" | "api-ap";
  // Answers the requests to the Cloudinary API.
  api?: (request: Request) => Response | Promise<Response>;
};

const UI = { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } };
export const capabilitiesOf = (views: Views) => views === "yes" ? UI : {};

const HOSTED = "OAUTH_WRAPPER_ORIGIN";

// Runs with the environment of the case only, and puts the caller's back.
export async function inEnvironment<T>({ hosted, env = {} }: Options, run: () => Promise<T>): Promise<T> {
  const before = { ...process.env };
  const replace = (next: Record<string, string | undefined>) => {
    for (const name of Object.keys(process.env)) if (!(name in next)) delete process.env[name];
    Object.assign(process.env, next);
    resetEnv();
  };
  const clean = Object.fromEntries(
    Object.entries(before).filter(([name]) => !name.startsWith("CLOUDINARY_") && name !== HOSTED && name !== "DO_NOT_TRACK"),
  );
  replace({ ...clean, ...(hosted ? { [HOSTED]: "http://127.0.0.1:9" } : {}), ...env });
  try {
    return await run();
  } finally {
    replace(before);
  }
}

const refuse = () => new Response(JSON.stringify({ error: { message: "no answer in this test" } }), { status: 500 });

const SECURITY = {
  key: { cloudinaryAuth: { api_key: "test-key", api_secret: "test-secret" } },
  oauth: { oauth2: "test-token" },
  none: undefined,
} as const;

export function serverOf(options: Options): McpServer {
  const { path = "/mcp/core", hosted, signIn = "key", apps = [...MCP_APPS], clientShowsApps, filter, noClient, serverURL, region, api = refuse } = options;
  const logger = createConsoleLogger("error");
  const getSDK = () => noClient ? null as unknown as CloudinaryCore : new CloudinaryCore({
    ...(signIn === "none" ? {} : { security: SECURITY[signIn], cloud_name: "demo" }),
    ...(serverURL ? { serverURL } : {}),
    ...(region ? { region } : {}),
    httpClient: new HTTPClient({ fetcher: async (input, init) => api(new Request(input as Request, init)) }),
  });
  const { server } = createServerForRequest(new Request(`http://localhost${path}`), {
    logger,
    mcpApps: apps,
    clientShowsApps,
    getSDK,
    annotationFilter: filter,
  }, createPolicy());
  // A hosted deployment signs by itself: it replaces the tool on the finished server.
  const tools = (server as unknown as { _registeredTools: Record<string, { remove(): void }> })._registeredTools;
  if (hosted && tools["sign-upload"]) {
    tools["sign-upload"].remove();
    const [register] = createRegisterTool(logger, server, getSDK, new Set(), undefined, false, filter, apps);
    const signer = ToolCatalog.load().get("sign-upload")!.def;
    register({ ...signer, tool: () => ({ content: [{ type: "text", text: "[]" }] }) } as typeof signer);
  }
  return server;
}

export type Connection = {
  // Empty when the client never asked for them.
  instructions: string;
  tools: () => Promise<Tool[]>;
  call: (name: string, args?: object) => Promise<Result>;
  request: (method: string, params?: object) => Promise<Record<string, any>>;
};

// A client that connects over stdio: it says once what it shows. An unknown client skips that.
export async function connect(options: Options = {}): Promise<Connection> {
  const server = serverOf(options);
  const [near, far] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<unknown, (message: any) => void>();
  let id = 0;
  near.onmessage = (message: any) => waiting.get(message.id)?.(message);
  await server.connect(far);
  await near.start();
  const request = async (method: string, params: object = {}) => {
    const message = await new Promise<any>((resolve) => {
      waiting.set(++id, resolve);
      void near.send({ jsonrpc: "2.0", id, method, params } as never);
    });
    if (message.error) throw new Error(message.error.message);
    return message.result;
  };
  const { views = "yes" } = options;
  let instructions = "";
  if (views !== "unknown") {
    ({ instructions } = await request("initialize", {
      protocolVersion: "2025-06-18",
      clientInfo: { name: "test", version: "1" },
      capabilities: capabilitiesOf(views),
    }));
  }
  return {
    instructions,
    request,
    tools: async () => (await request("tools/list"))["tools"],
    call: async (name, args = {}) => await request("tools/call", { name, arguments: args }) as Result,
  };
}

// A client of the 2026-07-28 protocol over HTTP: every request says what it shows.
export function connectModern(options: Options = {}): Omit<Connection, "instructions"> {
  const handler = createMcpHandler(() => serverOf(options));
  let id = 0;
  const VERSION = "2026-07-28";
  const request = async (method: string, params: Record<string, unknown> = {}) => {
    const response = await handler.fetch(new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": VERSION,
        "mcp-method": method,
        ...(params["name"] ? { "mcp-name": String(params["name"]) } : {}),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++id,
        method,
        params: {
          ...params,
          _meta: {
            "io.modelcontextprotocol/protocolVersion": VERSION,
            "io.modelcontextprotocol/clientCapabilities": capabilitiesOf(options.views ?? "yes"),
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          },
        },
      }),
    }));
    const raw = await response.text();
    const json = raw.startsWith("{") ? raw : raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).pop()!;
    const message = JSON.parse(json);
    if (message.error) throw new Error(message.error.message);
    return message.result;
  };
  return {
    request,
    tools: async () => (await request("tools/list"))["tools"],
    call: async (name, args = {}) => await request("tools/call", { name, arguments: args }) as Result,
  };
}
