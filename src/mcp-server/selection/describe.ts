/*
 * The describe-mcp-tool tool: one tool's full definition, for the configuration app only.
 */

import type { CallToolResult } from "@modelcontextprotocol/server";
import * as z from "zod";
import { type AnyToolDefinition, type CatalogEntry, ToolCatalog } from "./catalog.js";
import { inputSchemaOf } from "./parameters.js";
import { outputSchemaOf } from "./output.js";
import { definitionOf } from "./quality.js";
import { FULL } from "./selection.js";

export const DESCRIBE_MCP_TOOL = "describe-mcp-tool";

export const DESCRIBE_MCP_DESCRIPTION =
  "Return the description, annotations, input schema and output schema of one tool of this server. Used by the configuration app.";

export const describeMcpInput = { tool: z.string().describe("The tool name") };

// Shown to apps only; the host keeps it out of the model's tool list.
export const DESCRIBE_MCP_META = { ui: { visibility: ["app"] } };

export const DESCRIBE_MCP_ANNOTATIONS = {
  title: "Describe MCP Tool",
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

// The definition of a tool of the catalog, whether or not the connection serves it.
export function describeMcpTool(name: string): CallToolResult {
  const entry = ToolCatalog.load().get(name);
  if (!entry) {
    return { content: [{ type: "text", text: `Unknown tool: ${name}.` }], isError: true };
  }
  const definition = {
    name: entry.def.name,
    description: definitionOf(entry, FULL).description,
    annotations: entry.def.annotations ?? {},
    inputSchema: inputSchemaOf(entry) ?? { type: "object", properties: {} },
    ...(outputSchemaOf(entry.def.name) ? { outputSchema: outputSchemaOf(entry.def.name) } : {}),
  };
  return {
    content: [{ type: "text", text: JSON.stringify(definition) }],
    structuredContent: definition,
  };
}

// The tool as a catalog entry, for the dynamic executors.
export function describeMcpEntry(): CatalogEntry {
  const def = {
    name: DESCRIBE_MCP_TOOL,
    description: DESCRIBE_MCP_DESCRIPTION,
    args: describeMcpInput,
    annotations: DESCRIBE_MCP_ANNOTATIONS,
    tool: async (_client: unknown, args: { tool: string }) => describeMcpTool(args.tool),
  } as unknown as AnyToolDefinition;
  return { def, modules: [], subModules: [], tier: "read" };
}
