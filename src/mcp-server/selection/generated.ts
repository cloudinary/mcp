/*
 * The hand edits of the generated server files, as this code sees them.
 *
 * The generator compiles its own output before it merges the hand edits back,
 * so hand-written code must compile against the generated files without them.
 * Nothing else may read a hand-edited member of a generated type directly.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import type { CloudinaryCore } from "../../core.js";
import type { McpApp } from "../apps/config.js";
import type { MCPServerFlags } from "../flags.js";
import { createMCPServer } from "../server.js";
import type { AnyToolDefinition } from "./catalog.js";

// Options of createMCPServer, with the ones added by hand.
export type ServerDeps = Parameters<typeof createMCPServer>[0] & {
  mcpApps?: McpApp[] | undefined;
  // Whether the client shows MCP Apps, when the caller knows it and the request does not say.
  clientShowsApps?: boolean | undefined;
  instructions?: string | undefined;
  wrapTool?: ((def: AnyToolDefinition) => AnyToolDefinition) | undefined;
};

// Command-line flags, with the ones added by hand.
export type SelectionFlags = MCPServerFlags & {
  readonly limit?: string | undefined;
  readonly features?: string[] | undefined;
  readonly select?: string | undefined;
};

export type CreatedServer = {
  server: McpServer;
  tools: Array<{ name: string; description: string }>;
  toolMap: Map<string, AnyToolDefinition>;
  getClient: () => CloudinaryCore;
};

// Creates the generated server and returns it with the members added by hand.
export function createServer(
  deps: ServerDeps,
  create: (deps: ServerDeps) => object = createMCPServer,
): CreatedServer {
  const created = create(deps) as Partial<CreatedServer>;
  if (!created.toolMap || !created.getClient) {
    throw new Error(
      "src/mcp-server/server.ts has lost its hand edits: createMCPServer must return toolMap and getClient. See AGENT.md.",
    );
  }
  return created as CreatedServer;
}
