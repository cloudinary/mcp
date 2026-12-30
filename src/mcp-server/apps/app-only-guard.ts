/*
 * App-only tools stay with the apps.
 *
 * A tool marked `_meta.ui.visibility: ["app"]` is kept out of the model's
 * tool list by a host that implements MCP Apps (2026-01-26). A client without
 * MCP Apps knows nothing of that mark and would hand the tool to the model,
 * which could then ask for a signed upload, signed thumbnail URLs or a ZIP of
 * any assets. Such a client shows no app, so nothing there needs these tools:
 *
 * - tools/list leaves them out when the client declared no MCP Apps support.
 * - tools/call refuses them for such a client.
 *
 * When the server cannot tell (see clientAppSupport in ui-hint.ts), the tools
 * stay: an app that is shown must keep working.
 *
 * They are never in the catalog, so no selection names them and no dynamic
 * executor, which the model calls, can run them (attach.ts).
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { clientAppSupport } from "./ui-hint.js";

export const APP_ONLY_REFUSAL =
  "This tool is used by the Cloudinary views only, and this client shows no such view.";

// MCP Apps (2026-01-26): a host keeps an app-only tool out of the model's
// tool list and lets only this server's app call it. Spread into a tool, so it
// compiles against the generated tool type.
export const APP_ONLY_META = { _meta: { ui: { visibility: ["app"] } } };

export function attachAppOnlyGuard(
  server: McpServer,
  appOnlyTools: ReadonlySet<string>,
): void {
  if (appOnlyTools.size === 0) return;

  server.server.use("tools/list", async (request, ctx, next) => {
    const result = await next(request, ctx);
    const tools = (result as { tools?: unknown }).tools;
    if (!Array.isArray(tools) || clientAppSupport(server, ctx) !== "no") {
      return result;
    }
    return {
      ...result,
      tools: tools.filter((tool) =>
        !appOnlyTools.has(String((tool as { name?: unknown } | null)?.name))
      ),
    };
  });

  server.server.use("tools/call", async (request, ctx, next) => {
    const name = (request.params as { name?: unknown } | undefined)?.name;
    if (
      typeof name === "string" && appOnlyTools.has(name)
      && clientAppSupport(server, ctx) === "no"
    ) {
      return { content: [{ type: "text", text: APP_ONLY_REFUSAL }], isError: true };
    }
    return next(request, ctx);
  });
}
