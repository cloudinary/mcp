import { describe, expect, test } from "bun:test";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { nameKey } from "../../src/mcp-server/selection/names.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import { MODULES, PRESETS } from "../../src/mcp-server/selection/groups.ts";
import { Selection } from "../../src/mcp-server/selection/selection.ts";

const catalog = ToolCatalog.load();

function resolve(url: string, headers: Record<string, string> = {}) {
  return Selection.fromRequest(
    new Request(`http://localhost${url}`, { headers }),
  ).resolve(catalog);
}

function codeOf(url: string, headers: Record<string, string> = {}) {
  try {
    resolve(url, headers);
  } catch (error) {
    if (error instanceof SelectionError) return error.code;
    throw error;
  }
  return undefined;
}

describe("plain words", () => {
  const same: [string, string][] = [
    ["/mcp/all", "/mcp/t_all"],
    ["/mcp/core", "/mcp/t_core"],
    ["/mcp/video", "/mcp/t_video"],
    ["/mcp/settings", "/mcp/m_settings"],
    ["/mcp/video:live_streams", "/mcp/m_video:live-streams"],
    ["/mcp/all/readonly", "/mcp/t_all/x_write"],
    ["/mcp/video,readonly/core", "/mcp/t_video,x_write/t_core"],
    ["/mcp/core/analysis,fl_dynamic", "/mcp/t_core/t_analysis,fl_dynamic"],
    ["/mcp?select=all/readonly", "/mcp/t_all/x_write"],
  ];
  for (const [words, prefixed] of same) {
    test(`${words} = ${prefixed}`, () => {
      expect(resolve(words)).toEqual(resolve(prefixed));
    });
  }

  test("an unknown word is an error that lists the words", () => {
    expect(codeOf("/mcp/nope")).toBe("invalid_component");
    expect(codeOf("/mcp/upload-asset")).toBe("invalid_component");
  });

  test("two words in one component are two actions", () => {
    expect(codeOf("/mcp/core,video")).toBe("multiple_actions");
  });

  test("a group name that reads as a key or a reserved word is refused", () => {
    const defs = new Map(
      ["upload-asset"].map((n) => [n, catalog.get(n)!.def] as const),
    );
    const modules = { m: { upload: ["upload-asset"] } };
    expect(() => new ToolCatalog(defs, modules, { readonly: [] })).toThrow(
      "Reserved group names: readonly",
    );
    expect(() => new ToolCatalog(defs, modules, { "read-only": [] })).toThrow(
      "Reserved group names: read-only",
    );
    expect(() => new ToolCatalog(defs, { "x-ray": modules.m }, {})).toThrow(
      "Reserved group names: x-ray",
    );
    expect(() => new ToolCatalog(defs, modules, { write: [] })).toThrow(
      "Reserved group names: write",
    );
    expect(() => new ToolCatalog(defs, modules, { a_b: [], "A-B": [] }))
      .toThrow("read as the same name");
    expect(() => new ToolCatalog(defs, modules, { M: [] }, {}, [])).not
      .toThrow();
  });
});

describe("forgiving names", () => {
  const same: [string, string][] = [
    ["/mcp/T_Core", "/mcp/t_core"],
    ["/mcp/t_Asset_Management", "/mcp/t_asset-management"],
    ["/mcp/m_video:Live_Streams", "/mcp/m_video:live-streams"],
    ["/mcp/op_upload_asset", "/mcp/op_upload-asset"],
    ["/mcp/op_uploadAsset", "/mcp/op_upload-asset"],
    ["/mcp/assetManagement", "/mcp/t_asset-management"],
    ["/mcp/m_structuredMetadata", "/mcp/m_structured-metadata"],
    ["/mcp/video:liveStreams", "/mcp/video:live-streams"],
    ["/mcp/core/x_deleteAsset", "/mcp/core/x_delete-asset"],
    ["/mcp/t_all,x_Settings:Upload_Presets", "/mcp/t_all,x_settings:upload-presets"],
    ["/mcp/t_all/X_WRITE", "/mcp/t_all/x_write"],
    ["/mcp/t_all/ReadOnly", "/mcp/t_all/x_write"],
    ["/mcp/t_all/FL_Dynamic", "/mcp/t_all/fl_dynamic"],
    ["/mcp/fl_inline-schemas", "/mcp/fl_inline_schemas"],
    ["/mcp/fl_inlineSchemas:3", "/mcp/fl_inline_schemas:3"],
    ["/mcp/op_searchAssets.maxResults,q_auto:low", "/mcp/op_search-assets.max_results,q_auto:low"],
    ["/mcp/t_all/read-only", "/mcp/t_all/x_write"],
    ["/mcp?tools=Upload_Asset&exclude=WRITE", "/mcp/op_upload-asset/x_write"],
  ];
  for (const [loose, exact] of same) {
    test(`${loose} = ${exact}`, () => {
      expect(resolve(loose)).toEqual(resolve(exact));
    });
  }

  test("names that differ only by case or _ cannot both exist", () => {
    const defs = new Map(
      ["upload-asset"].map((n) => [n, catalog.get(n)!.def] as const),
    );
    const modules = { files: { upload: ["upload-asset"] } };
    expect(() =>
      new ToolCatalog(defs, modules, {}, { upload_asset: "upload-asset" })
    ).toThrow("read as the same name");
    expect(() => new ToolCatalog(defs, { files: { "up-load": ["upload-asset"], upload: [] } }, {}))
      .toThrow("read as the same name");
  });

  test("no two parameters of a tool are read as the same name", () => {
    for (const tool of catalog.toolNames) {
      const names = catalog.parameterNames(tool);
      expect(new Set(names.map(nameKey)).size).toBe(names.length);
    }
  });

  test("the real groups load", () => {
    expect(() => new ToolCatalog(
      new Map(catalog.toolNames.map((n) => [n, catalog.get(n)!.def])),
      MODULES,
      PRESETS,
    )).not.toThrow();
  });
});

describe("flags", () => {
  test("dots join flags", () => {
    const r = resolve("/mcp/t_all/fl_dynamic.inline_schemas.public");
    expect(r.mode).toBe("dynamic");
    expect(r.features).toEqual(["inline_schemas"]);
    expect(r.public).toBe(true);
  });

  test("a dotted flag on a component keeps dynamic on that component", () => {
    const r = resolve("/mcp/t_core/m_analysis,fl_dynamic.insiders");
    expect(r.named).toEqual(resolve("/mcp/t_core").tools);
    expect(r.dynamic.length).toBeGreaterThan(0);
    expect(r.features).toEqual(["insiders"]);
  });

  test("features by query and by header", () => {
    expect(resolve("/mcp?features=inline_schemas,insiders").features).toEqual([
      "inline_schemas",
      "insiders",
    ]);
    expect(resolve("/mcp?insiders=true").features).toEqual(["insiders"]);
    expect(resolve("/mcp", { "cloudinary-features": "inline_schemas" }).features)
      .toEqual(["inline_schemas"]);
    expect(resolve("/mcp", { "cloudinary-insiders": "1" }).features).toEqual([
      "insiders",
    ]);
  });

  test("inline schemas take a number of results or all", () => {
    const value = (url: string, headers?: Record<string, string>) =>
      resolve(url, headers).inlineSchemas;
    expect(value("/mcp/all/fl_dynamic")).toBeUndefined();
    expect(value("/mcp/all/fl_dynamic.inline_schemas")).toBe(5);
    expect(value("/mcp/all/fl_dynamic.inline_schemas:3.public")).toBe(3);
    expect(value("/mcp/all/fl_inline_schemas:200")).toBe(200);
    expect(value("/mcp/all/fl_inline_schemas:9999")).toBe(9999);
    expect(value("/mcp/all/fl_inline-schemas:ALL")).toBe("all");
    expect(value("/mcp?features=inline_schemas:all")).toBe("all");
    expect(value("/mcp", { "cloudinary-features": "inline_schemas:2" })).toBe(2);
  });

  test("the last inline schemas flag wins", () => {
    expect(resolve("/mcp/fl_inline_schemas:3/fl_inline_schemas:all").inlineSchemas).toBe("all");
    expect(resolve("/mcp/fl_inline_schemas:3/fl_inline_schemas").inlineSchemas).toBe(5);
    expect(
      resolve("/mcp/fl_inline_schemas:3", { "cloudinary-features": "inline_schemas:1" }).inlineSchemas,
    ).toBe(1);
  });

  test("any other inline schemas value is an error, and so is a value on another flag", () => {
    for (const value of ["0", "-1", "x", "1.5", "", "10000", "9".repeat(23)]) {
      // A "." would start another flag in the path.
      expect(() => resolve(`/mcp?features=inline_schemas:${value}`)).toThrow("not a number of search results");
    }
    expect(() => resolve("/mcp/fl_output_schemas:3")).toThrow("does not take a value");
  });

  test("no features unless requested", () => {
    expect(resolve("/mcp/t_all/fl_dynamic").features).toEqual([]);
  });

  const errors: [string, string][] = [
    ["/mcp/fl_nope", "unknown_flag"],
    ["/mcp/fl_dynamic.nope", "unknown_flag"],
    ["/mcp?features=dynamic", "unknown_flag"],
    ["/mcp?mode=insiders", "unknown_flag"],
    ["/mcp?insiders=maybe", "invalid_value"],
    ["/mcp/fl_public:1", "invalid_value"],
    ["/mcp/fl_dynamic.code", "conflicting_modes"],
  ];
  for (const [url, code] of errors) {
    test(`${url} -> ${code}`, () => expect(codeOf(url)).toBe(code));
  }
});

describe("dynamic levels", () => {
  test("a bare flag is level 2", () => {
    expect(resolve("/mcp/fl_dynamic")).toEqual(resolve("/mcp/fl_dynamic:2"));
    expect(resolve("/mcp/fl_dynamic").level).toBe(2);
  });

  test("each carrier sets the level", () => {
    expect(resolve("/mcp/t_all/fl_dynamic:1").level).toBe(1);
    expect(resolve("/mcp/t_core/t_all,fl_dynamic:3").level).toBe(3);
    expect(resolve("/mcp?mode=dynamic:3").level).toBe(3);
    expect(resolve("/mcp", { "cloudinary-mcp-mode": "dynamic:1" }).level)
      .toBe(1);
  });

  test("the last level wins: path, query, header", () => {
    expect(resolve("/mcp/fl_dynamic:1/fl_dynamic:3").level).toBe(3);
    expect(resolve("/mcp/fl_dynamic:3/fl_dynamic").level).toBe(2);
    expect(resolve("/mcp/fl_dynamic:1?mode=dynamic:3").level).toBe(3);
    expect(
      resolve("/mcp/fl_dynamic:1?mode=dynamic:3", {
        "cloudinary-mcp-mode": "dynamic:2",
      }).level,
    ).toBe(2);
  });

  for (const level of ["0", "4", "x", "2:1", ""]) {
    test(`fl_dynamic:${level} is an error`, () => {
      expect(codeOf(`/mcp/fl_dynamic:${level}`)).toBe("invalid_value");
    });
  }
});

describe("format", () => {
  test("json unless requested", () => {
    expect(resolve("/mcp").format).toBe("json");
  });

  test("each carrier sets the format", () => {
    expect(resolve("/mcp/f_csv").format).toBe("csv");
    expect(resolve("/mcp/t_all,f_auto").format).toBe("auto");
    expect(resolve("/mcp?format=csv").format).toBe("csv");
    expect(resolve("/mcp?select=t_all/f_csv").format).toBe("csv");
    expect(resolve("/mcp", { "cloudinary-format": "auto" }).format).toBe(
      "auto",
    );
    expect(resolve("/mcp/F_CSV").format).toBe("csv");
  });

  test("the last format wins: path, query, header", () => {
    expect(resolve("/mcp/f_csv/t_all/f_json").format).toBe("json");
    expect(resolve("/mcp/f_csv?format=auto").format).toBe("auto");
    expect(resolve("/mcp/f_csv?format=auto,json").format).toBe("json");
    expect(
      resolve("/mcp/f_json?format=csv", { "cloudinary-format": "auto" }).format,
    ).toBe("auto");
  });

  test("a format changes nothing else", () => {
    const { format: _a, ...plain } = resolve("/mcp/t_all/x_write");
    const { format: _b, ...csv } = resolve("/mcp/t_all/x_write/f_csv");
    expect(csv).toEqual(plain);
  });

  test("an unknown format is an error even when a valid one follows", () => {
    expect(codeOf("/mcp/f_xml")).toBe("invalid_value");
    expect(codeOf("/mcp/f_xml/f_csv")).toBe("invalid_value");
    expect(codeOf("/mcp?format=xml")).toBe("invalid_value");
    expect(codeOf("/mcp/f_csv", { "cloudinary-format": "xml" })).toBe(
      "invalid_value",
    );
  });
});
