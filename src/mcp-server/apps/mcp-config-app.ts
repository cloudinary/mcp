/*
 * MCP App for configure-mcp: the home page's tool picker and install snippets, inside the chat.
 */

import { renderHome } from "../../home/index.js";
import { injectToolName } from "./uri.js";

export function getMcpConfigHtml(toolName?: string): string {
  return injectToolName(renderHome({ surface: "app" }), toolName);
}
