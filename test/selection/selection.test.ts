import { describe, expect, test } from "bun:test";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { executeTier } from "../../src/mcp-server/selection/dynamic.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import { MODULES, PRESETS } from "../../src/mcp-server/selection/groups.ts";
import { Selection } from "../../src/mcp-server/selection/selection.ts";
import { resolveSelection } from "../../src/mcp-server/selection/server.ts";

const catalog = ToolCatalog.load();
const BASE = "http://localhost";

function resolve(url: string, headers: Record<string, string> = {}) {
  return Selection.fromRequest(new Request(BASE + url, { headers }))
    .resolve(catalog);
}

function errorOf(fn: () => unknown): SelectionError {
  try {
    fn();
  } catch (error) {
    if (error instanceof SelectionError) return error;
    throw error;
  }
  throw new Error("expected a SelectionError");
}

const tier = (name: string) => catalog.get(name)?.tier;
const sorted = (names: string[]) => [...names].sort();
const core = sorted(PRESETS["core"] as string[]);
const assets = sorted(Object.values(MODULES["assets"] ?? {}).flat());
const analysis = sorted(Object.values(MODULES["analysis"] ?? {}).flat());

describe("catalog", () => {
  test("every registered tool is grouped", () => {
    expect(catalog.toolNames.length).toBe(128);
    for (const name of catalog.toolNames) {
      expect(catalog.get(name)?.subModules.length).toBeGreaterThan(0);
    }
  });

  test("every grouped name exists", () => {
    const grouped = Object.values(MODULES).flatMap((subs) =>
      Object.values(subs).flat()
    );
    const listed = Object.values(PRESETS).filter(Array.isArray).flat();
    for (const name of [...grouped, ...listed]) {
      expect(catalog.get(name)).toBeDefined();
    }
  });

  test("an unknown grouped name is rejected", () => {
    expect(() => new ToolCatalog(new Map(), { m: { s: ["nope"] } }, {}))
      .toThrow("Unknown tool");
  });

  test("core is 41 tools", () => {
    expect(core.length).toBe(41);
    expect(new Set(core).size).toBe(41);
  });
});

describe("deck URLs", () => {
  test("/mcp is default: core listed, the rest dynamic", () => {
    const r = resolve("/mcp");
    expect(r).toEqual(resolve("/mcp/t_default"));
    expect(r.mode).toBe("dynamic");
    expect(sorted(r.named)).toEqual(core);
    expect(r.dynamic.length).toBe(87);
  });

  test("two modules are a union", () => {
    const r = resolve("/mcp/m_assets/m_analysis");
    expect(sorted(r.tools)).toEqual(sorted([...assets, ...analysis]));
  });

  test("an exclude only affects its own component", () => {
    const r = resolve("/mcp/m_assets,x_destructive/m_analysis");
    expect(r.tools).not.toContain("delete-asset");
    expect(r.tools).toContain("create-folder");
    expect(sorted(r.tools.filter((n) => analysis.includes(n))))
      .toEqual(analysis);
  });

  test("sub-module with x_write leaves read-only tools", () => {
    const r = resolve("/mcp/m_assets:folders,x_write");
    expect(r.tools).toEqual(["search-folders"]);
  });

  test("several excludes in one component", () => {
    const r = resolve("/mcp/t_asset-management,x_collections,x_destructive");
    expect(r.tools).not.toContain("list-collections");
    expect(r.tools.some((n) => tier(n) === "destructive")).toBe(false);
    expect(r.tools).toContain("search-assets");
  });

  test("preset plus one tool", () => {
    const r = resolve("/mcp/t_core/op_analyze-captioning");
    expect(sorted(r.tools)).toEqual(sorted([...core, "analyze-captioning"]));
  });

  test("a dropped preset is an error listing the valid ones", () => {
    const e = errorOf(() => resolve("/mcp/t_dam-editor/op_generate-image"));
    expect(e.code).toBe("unknown_preset");
    expect(e.valid).toEqual([...Object.keys(PRESETS), "all"]);
  });

  test("all tools in dynamic mode", () => {
    const r = resolve("/mcp/t_all/fl_dynamic");
    expect(r.mode).toBe("dynamic");
    expect(r.tools.length).toBe(128);
  });

  test("a module in dynamic mode", () => {
    const r = resolve("/mcp/m_assets/fl_dynamic");
    expect(r.mode).toBe("dynamic");
    expect(sorted(r.tools)).toEqual(assets);
  });

  test("code mode is parsed and not served here", () => {
    expect(resolve("/mcp/t_all/fl_code").mode).toBe("code");
    const e = errorOf(() =>
      resolveSelection(new Request(`${BASE}/mcp/t_all/fl_code`))
    );
    expect(e.code).toBe("mode_not_available");
    expect(e.valid).toEqual(["named", "dynamic"]);
  });
});

describe("public flag", () => {
  test("is off unless requested", () => {
    expect(resolve("/mcp").public).toBe(false);
    expect(resolve("/mcp/t_all/fl_dynamic").public).toBe(false);
  });

  test("changes nothing but the flag", () => {
    for (
      const url of [
        "",
        "/t_all",
        "/m_analysis,x_write",
        "/t_all/fl_dynamic",
        "/t_core/t_all,fl_dynamic",
      ]
    ) {
      const plain = resolve(`/mcp${url}`);
      const open = resolve(`/mcp${url}/fl_public`);
      expect(open).toEqual({ ...plain, public: true });
    }
  });

  test("by query and header", () => {
    const plain = resolve("/mcp");
    expect(resolve("/mcp?mode=public")).toEqual({ ...plain, public: true });
    expect(resolve("/mcp", { "cloudinary-mcp-mode": "public" }))
      .toEqual({ ...plain, public: true });
  });

  test("combines with dynamic mode in one component", () => {
    const r = resolveSelection(
      new Request(`${BASE}/mcp/t_all/fl_dynamic,fl_public`),
    );
    expect(r.mode).toBe("dynamic");
    expect(r.public).toBe(true);
    expect(r.named).toEqual([]);
  });
});

describe("aliases", () => {
  const defs = new Map(
    catalog.toolNames.map((name) => [name, catalog.get(name)!.def]),
  );
  const aliased = new ToolCatalog(defs, MODULES, PRESETS, {
    "old-upload": "upload-asset",
  });
  const select = (url: string) =>
    Selection.fromRequest(new Request(BASE + url)).resolve(aliased);

  test("an old name selects the current tool", () => {
    expect(select("/mcp/op_old-upload").tools).toEqual(["upload-asset"]);
    expect(select("/mcp?tools=old-upload").tools).toEqual(["upload-asset"]);
  });

  test("an old name excludes the current tool", () => {
    expect(select("/mcp/t_core,x_old-upload").tools)
      .not.toContain("upload-asset");
    expect(select("/mcp?exclude=old-upload").tools)
      .not.toContain("upload-asset");
  });

  test("an alias must point at a tool and not hide one", () => {
    expect(() => new ToolCatalog(defs, MODULES, PRESETS, { old: "nope" }))
      .toThrow("Unknown tool");
    expect(() =>
      new ToolCatalog(defs, MODULES, PRESETS, {
        "delete-asset": "upload-asset",
      })
    ).toThrow("also a tool name");
  });

  test("a public tool that is not a tool is refused", () => {
    expect(() => new ToolCatalog(defs, MODULES, PRESETS, {}, ["nope"]))
      .toThrow('Unknown tool "nope" in public tools');
  });
});

describe("per-component dynamic", () => {
  test("core named, the rest dynamic", () => {
    const r = resolve("/mcp/t_core/t_all,fl_dynamic");
    expect(r.mode).toBe("dynamic");
    expect(r.tools.length).toBe(128);
    expect(sorted(r.named)).toEqual(core);
    expect(r.dynamic.length).toBe(87);
    expect(r.dynamic.some((n) => core.includes(n))).toBe(false);
  });

  test("order does not matter", () => {
    const a = resolve("/mcp/t_core/t_all,fl_dynamic");
    const b = resolve("/mcp/fl_dynamic,t_all/t_core");
    expect(b.named).toEqual(a.named);
    expect(b.dynamic).toEqual(a.dynamic);
  });

  test("a standalone flag makes everything dynamic", () => {
    const r = resolve("/mcp/t_core/t_all/fl_dynamic");
    expect(r.named).toEqual([]);
    expect(r.dynamic.length).toBe(128);
  });

  test("a single dynamic component is fully dynamic", () => {
    const r = resolve("/mcp/m_video,fl_dynamic");
    expect(r.mode).toBe("dynamic");
    expect(r.named).toEqual([]);
    expect(r.dynamic.length).toBe(29);
  });

  test("named mode has no dynamic tools", () => {
    const r = resolve("/mcp/t_core/m_video");
    expect(r.mode).toBe("named");
    expect(r.dynamic).toEqual([]);
    expect(r.named).toEqual(r.tools);
  });

  test("excludes apply to the dynamic component and to all", () => {
    const r = resolve("/mcp/t_core/t_all,fl_dynamic,x_video:canvas/x_destructive");
    expect(r.dynamic).not.toContain("list-canvas-applets");
    expect(r.tools.some((n) => tier(n) === "destructive")).toBe(false);
    expect(r.named).not.toContain("delete-asset");
  });

  test("select query and header forms", () => {
    const expected = resolve("/mcp/t_core/t_all,fl_dynamic");
    expect(resolve("/mcp?select=t_core/t_all,fl_dynamic").dynamic)
      .toEqual(expected.dynamic);
    const h = resolve("/mcp", { "cloudinary-select": "t_core/t_all,fl_dynamic" });
    expect(h.named).toEqual(expected.named);
    expect(h.dynamic).toEqual(expected.dynamic);
  });

  test("a header narrows both parts", () => {
    const r = resolve("/mcp/t_core/t_all,fl_dynamic", {
      "cloudinary-readonly": "true",
    });
    expect(r.tools.every((n) => tier(n) === "read")).toBe(true);
    expect(r.named.length).toBeGreaterThan(0);
    expect(r.dynamic.length).toBeGreaterThan(0);
  });
});

describe("other forms", () => {
  const path = "/mcp/m_assets,x_destructive/m_analysis";
  const expected = () => resolve(path).tools;

  test("select query", () => {
    expect(resolve(`/mcp?select=${path.slice(5)}`).tools).toEqual(expected());
  });

  test("select header", () => {
    const r = resolve("/mcp", { "cloudinary-select": path.slice(5) });
    expect(r.tools).toEqual(expected());
  });

  test("percent-encoded separators are decoded", () => {
    const r = resolve("/mcp/m_assets%2Cx_destructive%2Fm_analysis");
    expect(r.tools).toEqual(expected());
    expect(resolve("/mcp/m_assets%3Afolders").tools)
      .toEqual(resolve("/mcp/m_assets:folders").tools);
  });

  test("component order does not matter", () => {
    const r = resolve("/mcp/m_analysis/x_destructive,m_assets");
    expect(r.tools).toEqual(expected());
  });

  test("plain query is flat: an exclude applies to everything", () => {
    const r = resolve(
      "/mcp?modules=assets,settings&exclude=destructive",
    );
    expect(r.tools).toContain("list-upload-presets");
    expect(r.tools.some((n) => tier(n) === "destructive")).toBe(false);
  });

  test("plain query preset, tools, readonly and mode", () => {
    const r = resolve(
      "/mcp?preset=core&tools=analyze-captioning&readonly=true&mode=dynamic",
    );
    expect(r.mode).toBe("dynamic");
    expect(r.tools).toContain("search-assets");
    expect(r.tools.every((n) => tier(n) === "read")).toBe(true);
  });

  test("plain headers", () => {
    const r = resolve("/mcp", {
      "cloudinary-modules": "analysis",
      "cloudinary-mcp-mode": "dynamic",
    });
    expect(r.mode).toBe("dynamic");
    expect(sorted(r.tools)).toEqual(analysis);
  });

  test("a header narrows what the URL asks for", () => {
    const r = resolve("/mcp/t_all", { "cloudinary-modules": "analysis" });
    expect(sorted(r.tools)).toEqual(analysis);
    const none = resolve("/mcp/m_video", { "cloudinary-modules": "analysis" });
    expect(none.tools).toEqual([]);
  });

  test("a header exclude narrows the default", () => {
    const r = resolve("/mcp", { "cloudinary-readonly": "true" });
    expect(sorted(r.named)).toEqual(core.filter((n) => tier(n) === "read"));
    expect(r.tools.every((n) => tier(n) === "read")).toBe(true);
  });

  test("a trailing slash is ignored", () => {
    expect(sorted(resolve("/mcp/").named)).toEqual(core);
  });
});

describe("errors", () => {
  const cases: Array<[string, string, Record<string, string>?]> = [
    ["/mcp/m_nope", "unknown_module"],
    ["/mcp/m_assets:nope", "unknown_submodule"],
    ["/mcp/t_nope", "unknown_preset"],
    ["/mcp/op_nope", "unknown_tool"],
    ["/mcp/t_all,x_nope", "unknown_exclude"],
    ["/mcp/fl_nope", "unknown_flag"],
    ["/mcp/nope", "invalid_component"],
    ["/mcp/%E0%A4%A", "invalid_component"],
    ["/mcp/m_video,t_core", "multiple_actions"],
    ["/mcp/fl_dynamic/fl_code", "conflicting_modes"],
    ["/mcp?readonly=maybe", "invalid_value"],
    ["/mcp", "unknown_module", { "cloudinary-modules": "nope" }],
  ];

  for (const [url, code, headers] of cases) {
    test(`${url} -> ${code}`, () => {
      const e = errorOf(() => resolve(url, headers));
      expect(e.code).toBe(code as SelectionError["code"]);
      expect(e.valid.length).toBeGreaterThan(0);
    });
  }

  test("unknown module lists the modules", () => {
    expect(errorOf(() => resolve("/mcp/m_nope")).valid).toEqual(
      Object.keys(MODULES),
    );
  });
});

describe("executeTier", () => {
  const selected = new Map(
    ["search-assets", "create-folder", "delete-asset", "get-tx-reference"].map((name) => {
      const entry = catalog.get(name);
      if (!entry) throw new Error(name);
      return [name, entry] as const;
    }),
  );

  async function run(executor: "read" | "write" | "destructive", name: string) {
    let sdkCalls = 0;
    const getSDK = () => {
      sdkCalls++;
      throw new Error("SDK must not be built");
    };
    const result = await executeTier(
      executor,
      selected,
      name,
      {},
      getSDK,
      {} as never,
    );
    return { result, sdkCalls };
  }

  test("execute_read refuses a write tool", async () => {
    const { result, sdkCalls } = await run("read", "create-folder");
    expect(result.isError).toBe(true);
    expect(sdkCalls).toBe(0);
  });

  test("execute_read refuses a destructive tool", async () => {
    const { result, sdkCalls } = await run("read", "delete-asset");
    expect(result.isError).toBe(true);
    expect(sdkCalls).toBe(0);
  });

  test("execute_write refuses a destructive tool", async () => {
    const { result, sdkCalls } = await run("write", "delete-asset");
    expect(result.isError).toBe(true);
    expect(sdkCalls).toBe(0);
  });

  test("an unselected tool is refused", async () => {
    const { result, sdkCalls } = await run("read", "list-tags");
    expect(result.isError).toBe(true);
    expect(sdkCalls).toBe(0);
  });

  test("the matching tier reaches the SDK", async () => {
    const { sdkCalls } = await run("read", "get-tx-reference");
    expect(sdkCalls).toBe(1);
  });
});

describe("query continues the path", () => {
  const same: [string, string][] = [
    ["/mcp/t_core?select=m_analysis", "/mcp/t_core/m_analysis"],
    ["/mcp/t_core?modules=analysis", "/mcp/t_core/m_analysis"],
    ["/mcp/t_all?exclude=destructive", "/mcp/t_all/x_destructive"],
    ["/mcp/t_all?readonly=true", "/mcp/t_all/x_write"],
    ["/mcp/t_all?mode=dynamic", "/mcp/t_all/fl_dynamic"],
    ["/mcp/t_core?preset=all", "/mcp/t_core/t_all"],
    ["/mcp/m_video?select=t_core,fl_dynamic", "/mcp/m_video/t_core,fl_dynamic"],
    ["/mcp/fl_public?tools=upload-asset", "/mcp/fl_public/op_upload-asset"],
  ];
  for (const [withQuery, pathOnly] of same) {
    test(`${withQuery} = ${pathOnly}`, () => {
      expect(resolve(withQuery)).toEqual(resolve(pathOnly));
    });
  }

  test("two modes across path and query still conflict", () => {
    expect(errorOf(() => resolve("/mcp/fl_dynamic?mode=code")).code).toBe(
      "conflicting_modes",
    );
  });

  test("a header still narrows path plus query", () => {
    const r = resolve("/mcp/t_core?modules=analysis", {
      "cloudinary-readonly": "true",
    });
    expect(r.tools).toEqual(resolve("/mcp/t_core/m_analysis/x_write").tools);
  });
});

describe("case of the path", () => {
  test("the /mcp prefix is read in any case", () => {
    expect(resolve("/MCP/claude")).toEqual(resolve("/mcp/claude"));
    expect(resolve("/Mcp/readonly")).toEqual(resolve("/mcp/readonly"));
    expect(resolve("/MCP/T_Core/X_Destructive")).toEqual(
      resolve("/mcp/t_core/x_destructive"),
    );
  });

  test("an unknown name after an upper-case prefix is still an error", () => {
    expect(errorOf(() => resolve("/MCP/nope")).code).toBe(
      errorOf(() => resolve("/mcp/nope")).code,
    );
  });
});

describe("sign-upload tier", () => {
  test("is destructive, so x_destructive removes it", () => {
    expect(tier("sign-upload")).toBe("destructive");
    expect(resolve("/mcp/core").tools).toContain("sign-upload");
    expect(resolve("/mcp/core/x_destructive").tools).not.toContain(
      "sign-upload",
    );
  });
});
