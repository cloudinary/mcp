import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve, type SelectionManifest } from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import { ESSENTIAL_TOOLS, MODULES, PRESETS } from "../../src/mcp-server/selection/groups.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import { createPolicy } from "../../src/mcp-server/selection/server.ts";
import {
  presetTools,
  Selection,
} from "../../src/mcp-server/selection/selection.ts";

const catalog = ToolCatalog.load();
const sorted = (names: string[]) => [...names].sort();
const tools = (selection: string, from: ToolCatalog = catalog) =>
  sorted(Selection.parse(selection).resolve(from).tools);
const moduleTools = (module: string) =>
  sorted(Object.values(MODULES[module] ?? {}).flat());
const without = (names: string[], removed: string[]) =>
  names.filter((name) => !removed.includes(name));

function codeOf(selection: string): string | undefined {
  try {
    tools(selection);
  } catch (error) {
    if (error instanceof SelectionError) return error.code;
    throw error;
  }
  return undefined;
}

// Tool lists of the servers that preceded this one.
const EXISTING: Record<string, string[]> = JSON.parse(
  readFileSync(new URL("./existing-servers.json", import.meta.url), "utf8"),
);

describe("modules", () => {
  test("every tool is in exactly one sub-module", () => {
    for (const name of catalog.toolNames) {
      expect(catalog.get(name)?.subModules.length).toBe(1);
    }
  });

  test("module sizes", () => {
    const sizes = Object.fromEntries(
      Object.keys(MODULES).map((m) => [m, moduleTools(m).length]),
    );
    expect(sizes).toEqual({
      assets: 24,
      collections: 13,
      "structured-metadata": 11,
      transformations: 8,
      generation: 10,
      analysis: 18,
      video: 29,
      settings: 16,
    });
  });
});

describe("presets", () => {
  for (const [preset, expected] of Object.entries(EXISTING)) {
    test(`${preset} has the tools of the server it replaces`, () => {
      expect(tools(`t_${preset}`)).toEqual(expected);
    });
  }

  test("a new sub-module joins the preset that has the rest of its module", () => {
    const manifest: SelectionManifest = structuredClone(buildManifest(catalog, "0.0.0"));
    for (const [module, subModules] of Object.entries(manifest.modules)) {
      subModules["new"] = [`new-${module}`];
      manifest.tools.push({ ...manifest.tools[0]!, name: `new-${module}`, module, subModule: `${module}:new` });
    }
    const gained = Object.fromEntries(Object.keys(EXISTING).map((preset) => [
      preset,
      resolve(manifest, `/mcp/t_${preset}`).tools.filter((name) => name.startsWith("new-")).sort(),
    ]));
    expect(gained).toEqual({
      "asset-management": ["new-assets", "new-collections", "new-transformations"],
      "environment-config": ["new-settings"],
      "structured-metadata": ["new-structured-metadata"],
      analysis: ["new-analysis"],
      "media-generation": ["new-generation"],
      video: ["new-video"],
    });
  });

  const split = (selection: string) => {
    const { mode, named, dynamic } = Selection.parse(selection).resolve(catalog);
    return { mode, named: sorted(named), dynamic: sorted(dynamic) };
  };
  const core = sorted(PRESETS["core"] as string[]);

  test("core is the 42 listed tools", () => {
    expect(split("t_core")).toEqual({ mode: "named", named: core, dynamic: [] });
    expect(core.length).toBe(42);
  });

  test("default lists core and serves every other tool dynamically", () => {
    const served = split("t_default");
    expect(served.mode).toBe("dynamic");
    expect(served.named).toEqual(core);
    expect(served.dynamic).toEqual(without(tools("t_all"), served.named));
    expect(served.dynamic.length).toBe(87);
    expect(split("")).toEqual(served);
  });

  test("essentials lists the most used tools and serves every other tool dynamically", () => {
    const served = split("t_essentials");
    expect(served.mode).toBe("dynamic");
    expect(served.named).toEqual(sorted(ESSENTIAL_TOOLS));
    expect(served.named.length).toBe(22);
    expect(served.dynamic).toEqual(without(tools("t_all"), served.named));
  });

  test("claude is default without the generation module", () => {
    const generation = moduleTools("generation");
    const served = split("t_claude");
    expect(served).toEqual({
      mode: "dynamic",
      named: without(core, generation),
      dynamic: without(split("t_default").dynamic, generation),
    });
    expect(served.named.length).toBe(37);
    expect(served.dynamic.length).toBe(82);
  });

  test("chatgpt is core with no dynamic tools", () => {
    expect(split("t_chatgpt")).toEqual({ mode: "named", named: core, dynamic: [] });
  });

  test("an exclude narrows both parts of default", () => {
    for (const selection of ["t_default/x_destructive", "x_destructive"]) {
      const { named, dynamic } = split(selection);
      const tiers = [...named, ...dynamic].map((n) => catalog.get(n)?.tier);
      expect(tiers).not.toContain("destructive");
      expect(named.length).toBeGreaterThan(0);
      expect(dynamic.length).toBeGreaterThan(0);
    }
  });

  test("a limit of core keeps the default to core", () => {
    const limited = createPolicy({}, { limit: "core/x_destructive" })
      .apply(Selection.parse("").resolve(catalog));
    expect(limited.mode).toBe("named");
    expect(limited.dynamic).toEqual([]);
    expect(sorted(limited.tools)).toEqual(tools("t_core/x_destructive"));
  });

  test("a plain word names the preset before the module", () => {
    expect(tools("video")).toEqual(EXISTING["video"]!);
    expect(tools("video").length).toBe(33);
    expect(tools("m_video")).toEqual(moduleTools("video"));
    expect(tools("m_video").length).toBe(29);
    expect(tools("analysis").length).toBe(16);
    expect(tools("m_analysis").length).toBe(18);
  });

  test("a word that is only a module names the module", () => {
    expect(tools("settings")).toEqual(moduleTools("settings"));
    expect(tools("video:canvas")).toEqual(tools("m_video:canvas"));
  });

  const defs = new Map(
    catalog.toolNames.map((name) => [name, catalog.get(name)!.def]),
  );

  test("a preset may refer to another preset", () => {
    const nested = new ToolCatalog(defs, MODULES, {
      core: ["create-folder", "delete-asset"],
      safe: "t_core,x_destructive",
      more: "t_safe/op_list-tags",
    });
    expect(tools("t_more", nested)).toEqual(["create-folder", "list-tags"]);
  });

  test("a preset that refers to itself is refused", () => {
    const looped = new ToolCatalog(defs, MODULES, { a: "t_b", b: "t_a" });
    expect(() => presetTools(looped, "a")).toThrow("a -> b -> a");
  });

  test("a preset may mark a component dynamic and nothing else", () => {
    const mixed = new ToolCatalog(defs, MODULES, {
      a: "op_upload-asset/m_settings:usage,fl_dynamic",
    });
    const r = Selection.parse("t_a").resolve(mixed);
    expect(r.named).toEqual(["upload-asset"]);
    expect(r.dynamic).toEqual(["get-usage-details"]);
    for (const definition of ["t_all/fl_dynamic", "t_all,fl_public", "t_all/f_csv"]) {
      const flagged = new ToolCatalog(defs, MODULES, { a: definition });
      expect(() => presetTools(flagged, "a")).toThrow("may only select tools");
    }
  });
});

describe("excludes", () => {
  const all = tools("t_all");

  test("a bare word is read as a preset, then a module, then a tool", () => {
    expect(tools("t_all,x_video")).toEqual(without(all, EXISTING["video"]!));
    expect(tools("t_all,x_settings"))
      .toEqual(without(all, moduleTools("settings")));
    expect(tools("t_all,x_delete-asset")).toEqual(without(all, ["delete-asset"]));
  });

  test("a key says which one is meant", () => {
    expect(tools("t_all,x_t_video")).toEqual(tools("t_all,x_video"));
    expect(tools("t_all,x_m_video")).toEqual(without(all, moduleTools("video")));
    expect(tools("t_all,x_op_delete-asset"))
      .toEqual(tools("t_all,x_delete-asset"));
  });

  test("a sub-module is excluded by its full name", () => {
    const removed = MODULES["collections"]!["assets"]!;
    expect(tools("t_all,x_m_collections:assets")).toEqual(without(all, removed));
    expect(tools("t_all,x_collections:assets")).toEqual(without(all, removed));
    expect(codeOf("t_all,x_live-streams")).toBe("unknown_exclude");
    expect(codeOf("t_all,x_public-pages")).toBe("unknown_exclude");
  });

  test("a minus sign is the short form", () => {
    expect(tools("t_all,-m_video")).toEqual(tools("t_all,x_m_video"));
    expect(tools("t_all/-analysis")).toEqual(tools("t_all/x_analysis"));
    expect(tools("t_all/-write")).toEqual(tools("t_all/readonly"));
    expect(tools("t_default/-destructive")).toEqual(tools("t_default/x_destructive"));
    expect(tools("t_all,-op_delete-asset"))
      .toEqual(tools("t_all,x_delete-asset"));
    expect(tools("-write")).toEqual(tools("readonly"));
  });

  test("the exclude parameter takes the same items", () => {
    const viaQuery = (query: string) =>
      sorted(
        Selection.fromRequest(new Request(`http://localhost/mcp?${query}`))
          .resolve(catalog).tools,
      );
    expect(viaQuery("preset=all&exclude=m_video")).toEqual(tools("t_all/x_m_video"));
    expect(viaQuery("preset=all&exclude=video,destructive"))
      .toEqual(tools("t_all/x_video/x_destructive"));
  });

  test("an exclude cannot hold an exclude, a flag or a format", () => {
    for (const item of ["x_x_video", "x_-video", "x_fl_dynamic", "x_f_csv", "x_readonly"]) {
      expect(codeOf(`t_all,${item}`)).toBe("unknown_exclude");
    }
  });

  test("a keyed exclude reports its own kind of error", () => {
    expect(codeOf("t_all,x_m_nope")).toBe("unknown_module");
    expect(codeOf("t_all,x_t_nope")).toBe("unknown_preset");
    expect(codeOf("t_all,x_op_nope")).toBe("unknown_tool");
    expect(codeOf("t_all,x_video:nope")).toBe("unknown_submodule");
    expect(codeOf("t_all,x_nope")).toBe("unknown_exclude");
  });

  test("a limit may start with a minus sign", () => {
    const limited = createPolicy({}, { limit: "-write" })
      .apply(Selection.parse("t_all").resolve(catalog));
    expect(sorted(limited.tools)).toEqual(tools("t_all/readonly"));
  });
});
