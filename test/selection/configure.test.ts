import { CloudinaryCore } from "../../src/core.ts";
import { afterEach, describe, expect, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { registerAppResources } from "../../src/mcp-server/apps/extensions.ts";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import type { Register } from "../../src/mcp-server/extensions.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { CONFIGURE_TOOL, configureResult, type McpConfig, mcpConfigOf } from "../../src/mcp-server/selection/configure.ts";
import { createPolicy, createServerForRequest, resolveSelection } from "../../src/mcp-server/selection/server.ts";

const ORIGIN = "OAUTH_WRAPPER_ORIGIN";
const saved = process.env[ORIGIN];
afterEach(() => {
  if (saved === undefined) delete process.env[ORIGIN];
  else process.env[ORIGIN] = saved;
});

const ctx = { mcpReq: { signal: new AbortController().signal } };
type Tools = Record<string, { handler: (...args: unknown[]) => Promise<CallToolResult> }>;

// Calls a tool of the server built for the request, by name or through the level 2 executor.
async function call(req: Request | undefined, executor = false): Promise<CallToolResult> {
  const { server } = createServerForRequest(req, { logger: createConsoleLogger("error") });
  const tools = (server as unknown as { _registeredTools: Tools })._registeredTools;
  if (!executor) return tools[CONFIGURE_TOOL]!.handler(ctx);
  return tools["execute-read"]!.handler({ name: CONFIGURE_TOOL, arguments: {} }, ctx);
}

const configOf = (result: CallToolResult) => result.structuredContent as McpConfig;

describe("catalog", () => {
  const catalog = ToolCatalog.load();
  const served = (path: string) => resolveSelection(new Request(`http://localhost${path}`));

  test("configure-mcp is the settings:mcp sub-module", () => {
    expect(catalog.get(CONFIGURE_TOOL)?.subModules).toEqual(["settings:mcp"]);
  });

  test("on demand in default and claude, listed in all, not in core or chatgpt", () => {
    expect(served("/mcp").dynamic).toContain(CONFIGURE_TOOL);
    expect(served("/mcp/claude").dynamic).toContain(CONFIGURE_TOOL);
    expect(served("/mcp/all").named).toContain(CONFIGURE_TOOL);
    for (const preset of ["core", "chatgpt"]) {
      expect(served(`/mcp/${preset}`).tools).not.toContain(CONFIGURE_TOOL);
    }
  });

  test("read-only: kept by readonly", () => {
    expect(catalog.get(CONFIGURE_TOOL)?.tier).toBe("read");
    expect(served("/mcp/all/readonly").named).toContain(CONFIGURE_TOOL);
  });
});

describe("configuration of a request", () => {
  test("a local server URL comes from the request", async () => {
    delete process.env[ORIGIN];
    const config = configOf(await call(new Request("http://localhost:2718/mcp/default/f_csv"), true));
    expect(config).toMatchObject({ surface: "local", run: "url", url: "http://localhost:2718/mcp/default/f_csv", format: "csv" });
    expect(config.onDemand).toContain(CONFIGURE_TOOL);
    expect(config.onDemand).toHaveLength(87);
  });

  test("a hosted server URL takes the service's origin and the request path", async () => {
    process.env[ORIGIN] = "https://mcp.example.test/";
    const config = configOf(await call(new Request("http://localhost/mcp/core/op_configure-mcp")));
    expect(config).toMatchObject({ surface: "hosted", run: "url", url: "https://mcp.example.test/mcp/core/op_configure-mcp" });
    expect(config.listed).toHaveLength(42);
    expect(config.onDemand).toEqual([]);
  });

  test("stdio has no URL; with no selection the default is served", async () => {
    delete process.env[ORIGIN];
    const config = configOf(await call(undefined, true));
    expect(config.surface).toBe("local");
    expect(config.run).toBe("stdio");
    expect(config.url).toBeUndefined();
    expect(config.listed).toHaveLength(41);
    expect(config.onDemand).toHaveLength(87);
  });

  test("on demand, the executor runs it with the same configuration", async () => {
    delete process.env[ORIGIN];
    const config = configOf(await call(new Request("http://localhost:2718/mcp/all,fl_dynamic"), true));
    expect(config.listed).toEqual([]);
    expect(config.onDemand).toContain(CONFIGURE_TOOL);
    expect(config.url).toBe("http://localhost:2718/mcp/all,fl_dynamic");
  });

  test("the policy applies: the configuration is what is served", () => {
    delete process.env[ORIGIN];
    const req = new Request("http://localhost:2718/mcp/all");
    const config = mcpConfigOf(req, resolveSelection(req, createPolicy({}, { limit: "core/op_configure-mcp" })));
    expect(config.listed).toHaveLength(43);
  });
});

describe("result", () => {
  const base: McpConfig = { surface: "local", run: "stdio", listed: ["a", "b"], onDemand: [], level: 2, format: "json", features: [] };

  test("the text names the URL, the tools, and how to change them", () => {
    const text = (configureResult({ ...base, surface: "hosted", run: "url", url: "https://x.test/mcp" }).content[0] as { text: string }).text;
    expect(text).toContain("Server URL: https://x.test/mcp");
    expect(text).toContain("Listed tools (2): a, b");
    expect(text).toContain("No tools are found through search.");
    expect(text).toContain("cannot be changed from the chat");
  });

  test("shortened definitions are named with their exceptions", () => {
    const req = new Request("http://localhost/mcp/core/op_upload-asset,q_max/op_search-assets.fields,q_max/q_auto:eco");
    const config = mcpConfigOf(req, resolveSelection(req));
    expect(config.quality).toBe("eco");
    expect((configureResult(config).content[0] as { text: string }).text)
      .toContain("Tool definitions: quality auto:eco, except upload-asset max, search-assets.fields max.");
    expect((configureResult(base).content[0] as { text: string }).text).not.toContain("Tool definitions:");
    const described = new Request("http://localhost/mcp/core/q_auto:eco:description");
    expect((configureResult(mcpConfigOf(described, resolveSelection(described))).content[0] as { text: string }).text)
      .toContain("Tool definitions: quality auto:eco:description.");
  });

  test("a server with a URL links to its configuration page, stdio does not", () => {
    const text = (c: McpConfig) => (configureResult(c).content[0] as { text: string }).text;
    const base = { surface: "local", listed: [], onDemand: [], level: 2, format: "json", features: [] } as const;
    expect(text({ ...base, run: "url", url: "http://localhost:2718/mcp/core/video,fl_dynamic" }))
      .toContain("http://localhost:2718/#/mcp/core/video,fl_dynamic");
    expect(text({ ...base, run: "stdio" })).not.toContain("/#/");
  });

  test("the text explains how to write a selection, and its examples are valid", () => {
    const text = (c: McpConfig) => (configureResult(c).content[0] as { text: string }).text;
    const base = { surface: "local", listed: [], onDemand: [], level: 2, format: "json", features: [] } as const;
    const url = text({ ...base, run: "url", url: "http://localhost:2718/mcp/core" });
    expect(url).toContain("http://localhost:2718/mcp/<components>");
    expect(url).toContain("structured-metadata");
    for (const example of url.match(/http:\/\/localhost:2718\/mcp\/[^\s<]+/g)!.filter((u) => !u.includes("#"))) {
      expect(() => resolveSelection(new Request(example))).not.toThrow();
    }
    expect(text({ ...base, run: "stdio" })).toContain("start --select <components>");
  });

  test("the structured content is the configuration", () => {
    expect(configureResult(base).structuredContent).toEqual(base);
  });
});

describe("app", () => {
  // Registers the app resources with a recorder and reads the mcp-config one.
  function readApp() {
    const templates: { name: string; read: (...args: unknown[]) => Promise<{ contents: { mimeType: string; text: string }[] }> }[] = [];
    const register = { resourceTemplate: (def: never) => templates.push(def) } as unknown as Register;
    registerAppResources(register, new Set(["mcp-config"]));
    expect(templates.map((t) => t.name)).toEqual(["Cloudinary Apps", "MCP Configuration"]);
    const uri = new URL("ui://cloudinary/mcp-config/configure-mcp.html");
    return templates[1]!.read(new CloudinaryCore({ cloud_name: "demo" }), uri, { tool: CONFIGURE_TOOL }, {});
  }

  test("the tool points at the app", () => {
    expect(ToolCatalog.load().get(CONFIGURE_TOOL)?.def._meta).toEqual({ ui: { resourceUri: "ui://cloudinary/mcp-config/configure-mcp.html" } });
  });

  test("the app is the home page in app mode, with the tool name", async () => {
    const { contents: [content] } = await readApp();
    expect(content!.mimeType).toBe("text/html;profile=mcp-app");
    expect(content!.text).toContain('<script type="application/json" id="home-config">{"surface":"app"}</script>');
    expect(content!.text).toContain('window.__MCP_TOOL_NAME__="configure-mcp"');
  });
});
