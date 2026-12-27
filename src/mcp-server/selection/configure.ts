/*
 * The configure-mcp tool: what the connection serves, for the model and the configuration app.
 */

import type { CallToolResult } from "@modelcontextprotocol/server";
import { isRemoteMCP } from "../../hooks/runtimeMode.js";
import type { AnyToolDefinition } from "./catalog.js";
import { MODULES } from "./groups.js";
import {
  type InlineSchemas,
  qualityValue,
  type ResolvedSelection,
  type SharedQuality,
  sharedQuality,
} from "./selection.js";

export const CONFIGURE_TOOL = "configure-mcp";

// The levels are absent when every definition is complete.
export type McpConfig = Partial<SharedQuality> & {
  surface: "hosted" | "local";
  run: "stdio" | "url";
  url?: string;
  listed: string[];
  onDemand: string[];
  level: number;
  format: string;
  features: string[];
  inlineSchemas?: InlineSchemas;
};

// The connection's URL: the server's origin and the path the client connected to.
function urlOf(origin: string, req: Request | undefined): string {
  const path = req ? new URL(req.url).pathname : "/mcp";
  return origin.replace(/\/+$/, "") + path;
}

// What a request is served, and how the client reaches the server.
export function mcpConfigOf(
  req: Request | undefined,
  selection: ResolvedSelection,
): McpConfig {
  const { quality, qualities } = sharedQuality(selection.tools, selection.quality);
  const served = {
    listed: selection.named,
    onDemand: selection.dynamic,
    level: selection.level,
    format: selection.format,
    features: selection.features,
    ...(selection.inlineSchemas !== undefined ? { inlineSchemas: selection.inlineSchemas } : {}),
    ...(quality !== "max" ? { quality } : {}),
    ...(Object.keys(qualities).length > 0 ? { qualities } : {}),
  };
  const hostedOrigin = isRemoteMCP() ? process.env["OAUTH_WRAPPER_ORIGIN"] : undefined;
  if (hostedOrigin) {
    return { surface: "hosted", run: "url", url: urlOf(hostedOrigin, req), ...served };
  }
  if (req) {
    return { surface: "local", run: "url", url: urlOf(new URL(req.url).origin, req), ...served };
  }
  return { surface: "local", run: "stdio", ...served };
}

// The server's configuration page opened on the connection's selection.
export function pageOf(url: string): string {
  const { origin, pathname } = new URL(url);
  return `${origin}/#${pathname}`;
}

const GUIDE_URL = "https://github.com/cloudinary/mcp/blob/main/TOOL_SELECTION.md";

// How to write a selection, in brief, for a model asked to make one.
function syntaxLines(config: McpConfig): string[] {
  const base = config.url ? new URL(config.url).origin + "/mcp" : "/mcp";
  return [
    "",
    `To write a selection for the user: ${config.url ? `${base}/<components>` : "start --select <components>, the part of a server URL after /mcp/"}. With no components the default is served.`,
    "- Components are separated by \"/\" and add up. Items inside a component are separated by \",\" and apply to that component only; in a component of their own they apply to the whole selection.",
    `- Select with one of: a preset (default, essentials, core, all), a module (${Object.keys(MODULES).join(", ")}), module:sub-module, or op_<tool>. One per component.`,
    "- Remove with -<item>, for example -m_video, -op_delete-asset, -destructive. readonly keeps only read-only tools.",
    "- fl_dynamic serves the tools through search instead of listing them; fl_dynamic:1 behind one tool, fl_dynamic:3 behind one executor. f_csv or f_auto return list results as CSV.",
    "- q_auto shortens tool definitions to save tokens: q_auto:best, q_auto:good (the same as q_auto), q_auto:eco, q_auto:low; q_max is the full definition. q_auto:eco:description, or :description after any other auto value, keeps the complete tool descriptions. It goes in a component, or in one of its own for the whole selection. op_<tool>.<parameter>,q_max sets one parameter.",
    `- Examples: ${base}/core/video,fl_dynamic lists core and serves video through search; ${base}/all/-m_analysis/readonly is every read-only tool outside analysis; ${base}/core/q_auto:eco is core with short definitions.`,
    `- An unknown name is an error that lists the valid ones. Full guide: ${GUIDE_URL}`,
  ];
}

// How much of the tool definitions is served; undefined when all are complete.
function qualityLine({ quality = "max", qualities = {} }: McpConfig): string | undefined {
  if (quality === "max" && Object.keys(qualities).length === 0) return undefined;
  const own = Object.entries(qualities).flatMap(([name, { level, parameters = {} }]) => [
    ...(level !== quality ? [`${name} ${qualityValue(level)}`] : []),
    ...Object.entries(parameters).map(([p, q]) => `${name}.${p} ${qualityValue(q)}`),
  ]);
  return `Tool definitions: quality ${qualityValue(quality)}${own.length > 0 ? `, except ${own.join(", ")}` : ""}.`;
}

// The tool result: a summary for the model and the full configuration for the app.
export function configureResult(config: McpConfig): CallToolResult {
  const lines = [
    config.url
      ? `Server URL: ${config.url}`
      : "This server runs over stdio, started by the client.",
    config.listed.length > 0
      ? `Listed tools (${config.listed.length}): ${config.listed.join(", ")}`
      : "No tools are in the tool list.",
    config.onDemand.length > 0
      ? `Found through search (${config.onDemand.length}, dynamic level ${config.level}): ${config.onDemand.join(", ")}`
      : "No tools are found through search.",
    `Output format: ${config.format}.${config.features.length > 0 ? ` Features: ${config.features.join(", ")}.` : ""}`,
    ...(qualityLine(config) ? [qualityLine(config)!] : []),
    "The tools cannot be changed from the chat. The user picks them in the app shown with this result, copies the new server URL or client configuration, replaces it in the client and reconnects.",
    ...(config.url
      ? [`If the client does not show the app, give the user this link to the same page: ${pageOf(config.url)}`]
      : []),
    ...syntaxLines(config),
  ];
  return {
    content: [{ type: "text", text: lines.join("\n") }],
    structuredContent: config,
  };
}

// The tool with the configuration of this request.
export function withMcpConfig<D extends AnyToolDefinition>(
  def: D,
  config: McpConfig,
): D {
  if (def.name !== CONFIGURE_TOOL) return def;
  return { ...def, tool: async () => configureResult(config) };
}
