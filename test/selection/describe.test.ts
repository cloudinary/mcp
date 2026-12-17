import { describe, expect, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { MCP_APPS, type McpApp } from "../../src/mcp-server/apps/config.ts";
import { appRoutingOf } from "../../src/mcp-server/apps/router.ts";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { DESCRIBE_MCP_TOOL, describeMcpTool } from "../../src/mcp-server/selection/describe.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import { createServerForRequest } from "../../src/mcp-server/selection/server.ts";

const ctx = { mcpReq: { signal: new AbortController().signal } };
type Tool = { _meta?: { ui?: { visibility?: string[] } }; handler: (...args: unknown[]) => Promise<CallToolResult> };

// The registered tools and the app routing of a path.
function serve(path: string, mcpApps: McpApp[] = [...MCP_APPS]) {
  const { server } = createServerForRequest(new Request(`http://localhost${path}`), { logger: createConsoleLogger("error"), mcpApps });
  return { tools: (server as unknown as { _registeredTools: Record<string, Tool> })._registeredTools, routing: appRoutingOf(server) };
}

describe("definition", () => {
  test("a tool's description, annotations and schemas", () => {
    const def = describeMcpTool("list-images").structuredContent as Record<string, any>;
    expect(def.name).toBe("list-images");
    expect(def.description).toBe(ToolCatalog.load().get("list-images")!.def.description);
    expect(def.annotations.readOnlyHint).toBe(true);
    expect(def.inputSchema.type).toBe("object");
    expect(def.outputSchema.type).toBe("object");
  });

  test("an unknown tool is an error", () => {
    expect(describeMcpTool("nope").isError).toBe(true);
  });
});

describe("where it is served", () => {
  test("listed for apps only, next to a listed configure-mcp", async () => {
    const { tools } = serve("/mcp/all");
    expect(tools[DESCRIBE_MCP_TOOL]!._meta?.ui?.visibility).toEqual(["app"]);
    const result = await tools[DESCRIBE_MCP_TOOL]!.handler({ tool: "upload-asset" }, ctx);
    expect((result.structuredContent as { name: string }).name).toBe("upload-asset");
  });

  test("not served without configure-mcp or without its app", () => {
    expect(serve("/mcp/core").tools[DESCRIBE_MCP_TOOL]).toBeUndefined();
    expect(serve("/mcp/all", ["asset-gallery"]).tools[DESCRIBE_MCP_TOOL]).toBeUndefined();
    expect(serve("/mcp", []).routing?.calls[DESCRIBE_MCP_TOOL]).toBeUndefined();
  });

  for (const [path, executor, extra] of [
    ["/mcp", "execute_read", {}],
    ["/mcp/all,fl_dynamic:3", "execute", {}],
    ["/mcp/all,fl_dynamic:1", "cloudinary", { action: "execute" }],
  ] as const) {
    test(`${path}: run by ${executor}, not listed, not found by search`, async () => {
      const { tools, routing } = serve(path);
      expect(tools[DESCRIBE_MCP_TOOL]).toBeUndefined();
      expect(routing?.calls[DESCRIBE_MCP_TOOL]?.via).toBe(executor);
      const result = await tools[executor]!.handler({ ...extra, name: DESCRIBE_MCP_TOOL, arguments: { tool: "list-images" } }, ctx);
      expect((result.structuredContent as { name: string }).name).toBe("list-images");
      const search = executor === "cloudinary"
        ? await tools[executor]!.handler({ action: "search", search_terms: ["describe"] }, ctx)
        : await tools["search_tools"]!.handler({ search_terms: ["describe"] }, ctx);
      expect(JSON.stringify(search)).not.toContain(DESCRIBE_MCP_TOOL);
    });
  }

  test("not a tool of the catalog or the wizard", () => {
    expect(ToolCatalog.load().get(DESCRIBE_MCP_TOOL)).toBeUndefined();
    expect(JSON.stringify(buildManifest(ToolCatalog.load(), "0.0.0"))).not.toContain(DESCRIBE_MCP_TOOL);
  });
});
