import { describe, expect, test } from "bun:test";
import type { McpApp } from "../../src/mcp-server/apps/config.ts";
import { MCP_APPS } from "../../src/mcp-server/apps/config.ts";
import { appRoutingOf, getRouterHtml, injectAppCalls, routerUri } from "../../src/mcp-server/apps/router.ts";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { createServerForRequest } from "../../src/mcp-server/selection/server.ts";

type Registered = Record<string, { _meta?: { ui?: { resourceUri?: string } } }>;

// The server of a path, its routing, and the app resource of each tool that declares one.
function serve(path: string, mcpApps: McpApp[] = [...MCP_APPS]) {
  const { server } = createServerForRequest(new Request(`http://localhost${path}`), {
    logger: createConsoleLogger("error"),
    mcpApps,
  });
  const tools = (server as unknown as { _registeredTools: Registered })._registeredTools;
  const apps = Object.fromEntries(
    Object.entries(tools).flatMap(([name, t]) => t._meta?.ui?.resourceUri ? [[name, t._meta.ui.resourceUri]] : []),
  );
  return { routing: appRoutingOf(server), apps };
}

const READ_APPS = ["configure-mcp", "get-asset-details", "list-files", "list-images", "list-videos", "search-assets"];

describe("executors declare the router app", () => {
  test("level 2: one router per tier executor that runs a tool with an app", () => {
    const { routing, apps } = serve("/mcp/all,fl_dynamic");
    expect(apps).toEqual({
      "execute-read": routerUri("execute-read"),
      "execute-write": routerUri("execute-write"),
      "execute-destructive": routerUri("execute-destructive"),
    });
    expect(Object.keys(routing!.routers["execute-read"]!).sort()).toEqual(READ_APPS);
    expect(routing!.routers["execute-destructive"]).toEqual({ "upload-asset": "asset-upload" });
    expect(routing!.routers["execute-write"]).toEqual({ "upload-from-computer": "asset-upload" });
  });

  test("level 3: the one executor", () => {
    const { routing, apps } = serve("/mcp/all,fl_dynamic:3");
    expect(apps).toEqual({ execute: routerUri("execute") });
    expect(Object.keys(routing!.routers["execute"]!).sort()).toEqual([...READ_APPS, "upload-asset", "upload-from-computer"].sort());
  });

  test("level 1: the single tool", () => {
    const { routing, apps } = serve("/mcp/all,fl_dynamic:1");
    expect(apps).toEqual({ cloudinary: routerUri("cloudinary") });
    expect(routing!.calls["list-images"]).toEqual({ via: "cloudinary", single: true });
  });

  test("mixed: listed tools keep their own app, the router covers the tools on demand", () => {
    const { routing, apps } = serve("/mcp");
    expect(apps["list-images"]).toBe("ui://cloudinary/asset-gallery/list-images.html");
    expect(apps["execute-read"]).toBe(routerUri("execute-read"));
    expect(apps["execute-destructive"]).toBeUndefined();
    expect(routing!.routers).toEqual({ "execute-read": { "configure-mcp": "mcp-config" } });
    expect(routing!.calls["list-images"]).toEqual({});
    expect(routing!.calls["configure-mcp"]).toEqual({ via: "execute-read" });
  });

  test("readonly: no router for an executor that is not there, and removed tools are not callable", () => {
    const { routing, apps } = serve("/mcp/all,fl_dynamic/readonly");
    expect(apps).toEqual({ "execute-read": routerUri("execute-read") });
    expect(routing!.calls["upload-asset"]).toBeUndefined();
  });

  test("apps off: no router", () => {
    expect(serve("/mcp/all,fl_dynamic", []).apps).toEqual({});
  });

  test("one app on: the router covers only its tools", () => {
    const { routing, apps } = serve("/mcp/all,fl_dynamic", ["asset-upload"]);
    expect(apps).toEqual({
      "execute-write": routerUri("execute-write"),
      "execute-destructive": routerUri("execute-destructive"),
    });
    expect(routing!.routers).toEqual({
      "execute-write": { "upload-from-computer": "asset-upload" },
      "execute-destructive": { "upload-asset": "asset-upload" },
    });
  });

  test("no dynamic tools: no routing", () => {
    const { routing, apps } = serve("/mcp/core");
    expect(routing).toBeUndefined();
    expect(Object.values(apps).some((uri) => uri.includes("/router/"))).toBe(false);
  });
});

describe("pages", () => {
  test("the router holds each app once and its tools", () => {
    const html = getRouterHtml({ "list-images": "asset-gallery", "list-videos": "asset-gallery" }, (app) => `<html><head></head><body>${app}</script></body></html>`);
    expect(html).toContain('var TOOLS={"list-images":"asset-gallery","list-videos":"asset-gallery"}');
    expect(html.match(/asset-gallery\\u003c\/script>/g)).toHaveLength(1);
    // Nothing in the embedded pages can close the router's own script.
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  test("the router opens the app for a tool name in any style", () => {
    const html = getRouterHtml({ "list-images": "asset-gallery" }, () => "<html><head></head></html>");
    const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
    const opened = (name: string) => {
      const window: Record<string, unknown> = {};
      let receive = (_: unknown) => {};
      window["parent"] = { postMessage() {} };
      window["addEventListener"] = (_: string, listener: typeof receive) => { receive = listener; };
      const page = { open() {}, write() {}, close() {} };
      new Function("window", "document", script)(window, page);
      receive({ source: window["parent"], data: { jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { name } } } });
      return window["__MCP_TOOL_NAME__"];
    };
    for (const name of ["list-images", "list_images", "ListImages", "mcp__cld__list_images"]) expect(opened(name)).toBe("list-images");
    expect(opened("list-videos")).toBeUndefined();
  });

  test("an app page gets the call map only on a connection with dynamic tools", () => {
    const page = "<html><head></head><body></body></html>";
    expect(injectAppCalls(page, undefined)).toBe(page);
    expect(injectAppCalls(page, { calls: { a: { via: "execute-read" } }, routers: {} }))
      .toContain('window.__MCP_CALLS__={"a":{"via":"execute-read"}};');
  });
});
