import { describe, expect, test } from "bun:test";
import { withVisibility } from "../../src/mcp-server/apps/attach.ts";
import { MCP_APPS, type McpApp } from "../../src/mcp-server/apps/config.ts";
import { localFileReference } from "../../src/mcp-server/apps/local-file-guard.ts";
import { appRoutingOf } from "../../src/mcp-server/apps/router.ts";
import { appToolOf } from "../../src/mcp-server/apps/ui-hint.ts";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { createServerForRequest } from "../../src/mcp-server/selection/server.ts";

const PICKER = "upload-from-computer", SIGN = "get-signed-thumbnails", ARCHIVE = "get-archive-download";
const HOSTED = "OAUTH_WRAPPER_ORIGIN";

type Ui = { resourceUri?: string; visibility?: string[] };
type Registered = Record<string, { _meta?: { ui?: Ui } }>;

function serve(path: string, mcpApps: McpApp[] = [...MCP_APPS]) {
  const { server } = createServerForRequest(new Request(`http://localhost${path}`), {
    logger: createConsoleLogger("error"),
    mcpApps,
  });
  const tools = (server as unknown as { _registeredTools: Registered })._registeredTools;
  return { names: Object.keys(tools), ui: (name: string) => tools[name]?._meta?.ui, routing: appRoutingOf(server) };
}

function hosted<T>(run: () => T): T {
  const before = process.env[HOSTED];
  process.env[HOSTED] = "http://localhost";
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env[HOSTED];
    else process.env[HOSTED] = before;
  }
}

describe("the apps' own tools", () => {
  test("are registered for the apps only", () => {
    const { ui } = serve("/mcp/core");
    expect(ui(SIGN)).toEqual({ visibility: ["app"] });
    expect(ui(ARCHIVE)).toEqual({ visibility: ["app"] });
  });

  test("are not in the catalog, so no selection or executor reaches them", () => {
    const { toolNames } = ToolCatalog.load();
    expect(toolNames).not.toContain(SIGN);
    expect(toolNames).not.toContain(ARCHIVE);
  });

  test("the archive tool follows generate-archive", () => {
    expect(serve("/mcp/core,-op_generate-archive").names).not.toContain(ARCHIVE);
    expect(serve("/mcp/core/readonly").names).not.toContain(ARCHIVE);
    expect(serve("/mcp/op_generate-archive").names).not.toContain(ARCHIVE);
  });

  test("previews are signed on a local server only, where a tool opens an asset app", () => {
    expect(serve("/mcp/op_list-tags").names).not.toContain(SIGN);
    expect(serve("/mcp/core", []).names).not.toContain(SIGN);
    expect(hosted(() => serve("/mcp/core").names)).not.toContain(SIGN);
  });

  test("a page opened by the router calls them directly", () => {
    const { routing } = serve("/mcp/all,fl_dynamic");
    expect(routing!.calls[SIGN]).toEqual({});
    expect(routing!.calls[ARCHIVE]).toEqual({});
  });
});

describe("the file picker", () => {
  test("is served with its app, by name or on demand", () => {
    expect(serve("/mcp/core").names).toContain(PICKER);
    expect(serve("/mcp/all,fl_dynamic").routing!.routers["execute-write"]).toEqual({ [PICKER]: "asset-upload" });
  });

  test("is left out when its app is off", () => {
    expect(serve("/mcp/core", ["asset-gallery"]).names).not.toContain(PICKER);
    expect(serve("/mcp/all,fl_dynamic", ["asset-gallery"]).routing!.routers["execute-write"]).toBeUndefined();
  });
});

describe("visibility", () => {
  const def = (name: string) => ToolCatalog.load().get(name)!.def;
  const uiOf = (name: string, apps: McpApp[] = [...MCP_APPS]) =>
    (withVisibility(def(name), apps) as { _meta?: { ui?: Ui } })._meta?.ui;

  test("a tool no app calls is for the model only", () => {
    for (const name of ["delete-asset", "generate-archive", "list-tags"]) expect(uiOf(name)).toEqual({ visibility: ["model"] });
  });

  test("upload-asset keeps its app and is for the model only", () => {
    expect(uiOf("upload-asset")).toEqual({ resourceUri: "ui://cloudinary/asset-upload/upload-asset.html", visibility: ["model"] });
  });

  test("an app can call the tools it needs", () => {
    for (const name of ["list-images", "get-asset-details", "sign-upload", "configure-mcp"]) {
      expect(uiOf(name)?.visibility).toBeUndefined();
    }
  });

  test("on demand, an app gets only the tools it uses and the executors that run them", () => {
    const { routing, ui } = serve("/mcp/all,fl_dynamic");
    expect(Object.keys(routing!.calls).sort()).toEqual([
      "configure-mcp", "describe-mcp-tool", ARCHIVE, "get-asset-details", SIGN,
      "list-files", "list-images", "list-videos", "search-assets", "sign-upload",
    ].sort());
    expect(ui("execute-write")?.visibility).toEqual(["model"]);
    expect(ui("execute-read")?.visibility).toBeUndefined();
    // sign-upload runs through it.
    expect(ui("execute-destructive")?.visibility).toBeUndefined();
    expect(serve("/mcp/all,fl_dynamic,-op_sign-upload").ui("execute-destructive")?.visibility).toEqual(["model"]);
  });

  test("an app that is off is not declared", () => {
    expect(uiOf("upload-asset", ["asset-gallery"])).toEqual({ visibility: ["model"] });
    expect(uiOf("sign-upload", ["asset-gallery"])).toEqual({ visibility: ["model"] });
  });
});

test("a local file is found in flat and in wrapped arguments", () => {
  const file = "file:///Users/maya/walnut-chair.png";
  expect(localFileReference({ file })).toBe(file);
  expect(localFileReference({ upload_request: { file } })).toBe(file);
  expect(localFileReference({ file: "https://example.com/walnut-chair.png" })).toBeUndefined();
});

test("the tool of a call is the named one, or the one an executor runs", () => {
  const routers = { cloudinary: { "list-images": "asset-gallery", "configure-mcp": "mcp-config" } };
  const tool = (name: string, args: object = {}) => appToolOf({ name, arguments: args }, new Set(["list-videos"]), routers);
  expect(tool("list-videos")).toBe("list-videos");
  expect(tool("cloudinary", { action: "execute", name: "listImages" })).toBe("list-images");
  expect(tool("cloudinary", { action: "describe", name: "list-images" })).toBeUndefined();
  expect(tool("cloudinary", { action: "execute", name: "configure-mcp" })).toBeUndefined();
  expect(tool("list-tags")).toBeUndefined();
});
