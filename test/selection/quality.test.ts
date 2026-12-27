import { describe, expect, test } from "bun:test";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { type CatalogEntry, ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import { choiceOf, inputSchemaOf, type JsonSchema, parametersOf, propertiesOf } from "../../src/mcp-server/selection/parameters.ts";
import {
  COMMON_PARAMETERS,
  definitionOf,
  firstSentence,
  FULL_PARAMETERS,
  unknownArguments,
} from "../../src/mcp-server/selection/quality.ts";
import { LEVELS, type Quality, type ToolQuality } from "../../src/mcp-server/selection/selection.ts";
import {
  createPolicy,
  createServerForRequest,
  resolveSelection,
} from "../../src/mcp-server/selection/server.ts";

const catalog = ToolCatalog.load();
const entry = (name: string): CatalogEntry => catalog.get(name)!;

const request = (path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${path}`, { headers });
const resolve = (path: string, headers?: Record<string, string>) =>
  resolveSelection(request(path, headers));

// The parameters a schema shows, with a list opened.
const shownIn = (schema: JsonSchema | null | undefined): [string, JsonSchema][] =>
  propertiesOf(schema).flatMap(([name, property]) =>
    name === "uploads" ? propertiesOf(property["items"]) : [[name, property]]
  );

// The level of a tool in a selection.
const level = (path: string, tool: string, headers?: Record<string, string>): Quality => {
  const resolved = resolve(path, headers);
  expect(resolved.tools).toContain(tool);
  return resolved.quality?.[tool]?.level ?? "max";
};

const errorOf = (run: () => unknown): SelectionError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SelectionError) return error;
    throw error;
  }
  throw new Error("expected a SelectionError");
};

// upload-asset is in core; analyze-video and create-live-stream only in video.
const CORE = "upload-asset";
const VIDEO = "create-live-stream";

describe("levels of a selection", () => {
  test("every value, and auto:max as max", () => {
    const values: [string, Quality][] = [
      ["max", "max"],
      ["auto:max", "max"],
      ["auto:best", "best"],
      ["auto", "good"],
      ["auto:good", "good"],
      ["auto:eco", "eco"],
      ["AUTO:LOW", "low"],
      ["auto:description", "good:description"],
      ["auto:good:description", "good:description"],
      ["auto:best:description", "best:description"],
      ["auto:eco:description", "eco:description"],
      ["AUTO:LOW:Description", "low:description"],
    ];
    for (const [value, expected] of values) {
      expect(level(`/mcp/core/q_${value}`, CORE)).toBe(expected);
      expect(level(`/mcp/core?quality=${value}`, CORE)).toBe(expected);
      expect(level("/mcp/core", CORE, { "cloudinary-quality": value })).toBe(expected);
    }
  });

  test("any other value is an error that lists the valid ones, without auto:max", () => {
    for (const value of ["80", "100", "auto:80", "eco", "auto:", "max:eco", "auto:eco:x", "max:description", "auto:max:description", "description", "auto:description:eco", "auto:eco:descriptions"]) {
      const error = errorOf(() => resolve(`/mcp/core/q_${value}`));
      expect(error.code).toBe("invalid_value");
      const values = ["auto", "auto:best", "auto:good", "auto:eco", "auto:low"];
      expect(error.valid).toEqual(["max", ...values, ...values.map((v) => `${v}:description`)]);
    }
  });

  test("q_max is the same as no level", () => {
    for (const path of ["/mcp", "/mcp/core", "/mcp/all/fl_dynamic"]) {
      expect(resolve(`${path}/q_max`)).toEqual(resolve(path));
    }
  });

  test("inside a component it applies to that component", () => {
    expect(level("/mcp/core,q_auto:eco/video", CORE)).toBe("eco");
    expect(level("/mcp/core,q_auto:eco/video", VIDEO)).toBe("max");
  });

  test("on its own it applies to every component without a level, listed or dynamic", () => {
    expect(level("/mcp/core,q_max/video/q_auto", CORE)).toBe("max");
    expect(level("/mcp/core,q_max/video/q_auto", VIDEO)).toBe("good");
    expect(level("/mcp/q_auto:eco", CORE)).toBe("eco");
    expect(level("/mcp/q_auto:eco", VIDEO)).toBe("eco");
    expect(level("/mcp/all/q_auto/q_auto:low", CORE)).toBe("low");
  });

  test("listed wins over dynamic and brings its own level", () => {
    const path = "/mcp/core,q_auto:eco/all,fl_dynamic";
    expect(level(path, CORE)).toBe("eco");
    expect(level(path, VIDEO)).toBe("max");
    expect(level("/mcp/core/all,fl_dynamic,q_auto:eco", CORE)).toBe("max");
    expect(level("/mcp/core/all,fl_dynamic,q_auto:eco", VIDEO)).toBe("eco");
  });

  test("between two of the same kind the last wins, and no level is the one of the whole selection", () => {
    expect(level("/mcp/core,q_auto:eco/all,q_auto:best", CORE)).toBe("best");
    expect(level("/mcp/core,q_auto:best/all,q_auto:eco", CORE)).toBe("eco");
    expect(level("/mcp/core,q_auto:eco/all", CORE)).toBe("max");
    expect(level("/mcp/all/core,q_auto:eco", CORE)).toBe("eco");
    expect(level("/mcp/all/core,q_auto:eco", VIDEO)).toBe("max");
    expect(level("/mcp/core,q_auto:eco/op_upload-asset", CORE)).toBe("max");
    expect(level("/mcp/core/assets,q_auto:eco", CORE)).toBe("eco");
    expect(level("/mcp/core/assets,q_auto:eco", "list-collections")).toBe("max");
    expect(level("/mcp/core/assets,q_auto:eco/q_auto", CORE)).toBe("eco");
    expect(level("/mcp/core/assets,q_auto:eco/q_auto", "list-collections")).toBe("good");
    expect(resolve("/mcp/assets,q_auto:eco/core")).toEqual(resolve("/mcp/core"));
    expect(level("/mcp/assets,q_auto:eco/assets:upload,q_max", CORE)).toBe("max");
    expect(level("/mcp/op_upload-asset,q_max/core,q_auto:eco", CORE)).toBe("max");
    expect(level("/mcp/core,q_auto:eco", CORE, { "cloudinary-select": "core/assets,q_auto:low" })).toBe("low");
  });

  test("the last of the same kind also decides about complete descriptions", () => {
    expect(level("/mcp/core,q_auto:eco:description/all,q_auto", CORE)).toBe("good");
    expect(level("/mcp/core,q_auto/assets,q_auto:eco:description", CORE)).toBe("eco:description");
    expect(level("/mcp/core,q_auto:eco:description/all,q_auto", VIDEO)).toBe("good");
    expect(level("/mcp/core,q_auto:eco:description/all", CORE)).toBe("max");
    expect(level("/mcp/core/op_upload-asset,q_auto:low:description/q_auto", CORE)).toBe("low:description");
  });

  test("a tool's own level wins both ways, and the last one given wins", () => {
    expect(level("/mcp/core/op_upload-asset,q_auto:eco", CORE)).toBe("eco");
    expect(level("/mcp/core,q_auto:eco/op_upload_asset,q_max", CORE)).toBe("max");
    expect(level("/mcp/core/op_upload-asset,q_max/op_upload-asset,q_auto:low", CORE)).toBe("low");
    expect(level("/mcp/core/op_upload-asset,q_auto:eco", "asset-rename")).toBe("max");
  });

  test("a header wins over the URL at the same step only", () => {
    const max = { "cloudinary-quality": "max" };
    expect(level("/mcp/all/q_auto:eco", CORE, max)).toBe("max");
    expect(level("/mcp/core,q_auto:eco", CORE, max)).toBe("eco");
    expect(level("/mcp/core,q_auto:eco", CORE, { "cloudinary-select": "core,q_max" })).toBe("max");
    expect(level("/mcp/core,q_auto:eco", CORE, { "cloudinary-select": "core" })).toBe("eco");
    expect(level("/mcp/core/op_upload-asset,q_auto:eco", CORE, { "cloudinary-select": "core,q_max" })).toBe("eco");
    expect(level("/mcp", CORE, { "cloudinary-select": "core,q_auto:eco" })).toBe("eco");
  });

  test("it never changes which tools are served", () => {
    const plain = resolve("/mcp/core/video,fl_dynamic/readonly");
    const { quality, ...rest } = resolve("/mcp/core,q_auto:eco/video,fl_dynamic,q_auto:low/readonly/q_auto");
    expect(quality).toBeDefined();
    expect(rest).toEqual(plain);
  });

  test("forced dynamic mode keeps the level, and a limit cannot have one", () => {
    const forced = resolveSelection(request("/mcp/core/q_auto:eco"), createPolicy({ dynamic: true }));
    expect(forced.named).toEqual([]);
    expect(forced.quality?.[CORE]?.level).toBe("eco");
    for (const limit of ["core/q_auto", "core,q_auto", "core/op_search-assets.expression,q_max"]) {
      expect(errorOf(() => createPolicy({}, { limit })).message).toContain("quality of tool definitions");
    }
  });
});

describe("the level of one parameter", () => {
  const parameters = (path: string, tool = "search-assets") => resolve(path).quality?.[tool];

  test("raised, lowered, with either spelling, last wins", () => {
    expect(parameters("/mcp/core,q_auto:eco/op_search-assets.max_results,q_max"))
      .toEqual({ level: "eco", parameters: { max_results: "max" } });
    expect(parameters("/mcp/core/op_search_assets.Max-Results,q_auto:low"))
      .toEqual({ level: "max", parameters: { max_results: "low" } });
    expect(parameters("/mcp/core/op_search-assets.fields,q_auto:low/op_search-assets.fields,q_auto:best"))
      .toEqual({ level: "max", parameters: { fields: "best" } });
    expect(parameters("/mcp/core/op_search-assets.fields,q_max")).toBeUndefined();
  });

  test("it adds no tool, and has no effect on a tool that is not served", () => {
    const { quality, ...rest } = resolve("/mcp/op_search-assets.expression,q_auto:low");
    expect(Object.keys(quality ?? {})).toEqual(["search-assets"]);
    expect(rest).toEqual(resolve("/mcp"));
    expect(resolve("/mcp/video/op_search-assets.expression,q_auto:low").quality).toBeUndefined();
    // A header that selects still replaces an empty URL.
    const headers = { "cloudinary-select": "video/op_search-assets.expression,q_max" };
    expect(resolve("/mcp", headers)).toEqual(resolve("/mcp/video"));
  });

  test("errors", () => {
    const unknown = errorOf(() => resolve("/mcp/op_search-assets.nope,q_max"));
    expect(unknown.code).toBe("unknown_parameter");
    expect(unknown.valid).toContain("expression");
    expect(errorOf(() => resolve("/mcp/op_nope.expression,q_max")).code).toBe("unknown_tool");
    for (const path of [
      "op_search-assets.expression",
      "op_search-assets.expression,fl_dynamic,q_max",
      "op_search-assets.expression,x_video,q_max",
      "op_search-assets.expression,q_auto:eco:description",
    ]) {
      expect(errorOf(() => resolve(`/mcp/${path}`)).message).toContain("It needs a q_ value");
    }
    for (const path of ["core,op_search-assets.expression,q_max", "op_search-assets.expression,core,q_max"]) {
      expect(errorOf(() => resolve(`/mcp/${path}`)).code).toBe("multiple_actions");
    }
    for (const path of ["core/x_op_search-assets.expression", "core/-search-assets.expression", "core?exclude=search-assets.expression"]) {
      expect(errorOf(() => resolve(`/mcp/${path}`)).message).toContain("op_search-assets.expression,q_auto:low");
    }
  });
});

describe("definitions", () => {
  const shown = (tool: string, quality: ToolQuality) =>
    shownIn(definitionOf(entry(tool), quality).inputSchema).map(([name]) => name);
  const schemaOf = (tool: string, name: string, quality: ToolQuality): JsonSchema | undefined =>
    Object.fromEntries(shownIn(definitionOf(entry(tool), quality).inputSchema))[name];
  const levels: Quality[] = ["best", "good", "eco", "low"];

  test("max is the definition as it is", () => {
    for (const name of catalog.toolNames) {
      const { description, inputSchema } = definitionOf(entry(name), { level: "max" });
      expect(inputSchema).toBe(inputSchemaOf(entry(name)));
      expect(description).toStartWith(entry(name).def.description.trim());
      if (!choiceOf(entry(name))) expect(description).toBe(entry(name).def.description);
    }
  });

  test("best and good show every parameter, and good describes only the free text", () => {
    const all = parametersOf(entry("asset-rename")).map((p) => p.name);
    expect(shown("asset-rename", { level: "best" })).toEqual(all);
    expect(shown("asset-rename", { level: "good" })).toEqual(all);
    expect(schemaOf("asset-rename", "overwrite", { level: "best" })?.["description"]).toBeDefined();
    expect(schemaOf("asset-rename", "overwrite", { level: "good" })?.["description"]).toBeUndefined();
    expect(schemaOf("asset-rename", "to_public_id", { level: "good" })?.["description"]).toBeDefined();
  });

  test("eco shows the mandatory and common parameters and names the others", () => {
    expect(shown("asset-rename", { level: "eco" }))
      .toEqual(["resource_type", "from_public_id", "to_public_id"]);
    const upload = definitionOf(entry("upload-asset"), { level: "eco" });
    const names = shownIn(upload.inputSchema).map(([name]) => name);
    expect(names.toSorted()).toEqual(["file", ...COMMON_PARAMETERS["upload-asset"]!].toSorted());
    expect(upload.description).toContain("Also: ");
    expect(upload.description).toContain(" eager,");
  });

  test("a list and alternatives are opened", () => {
    expect(shown("sign-upload", { level: "eco" }).toSorted())
      .toEqual(COMMON_PARAMETERS["sign-upload"]!.toSorted());
    expect(shown("visual-search-assets", { level: "eco" })).toEqual(["image_url", "image_asset_id", "text"]);
    expect(definitionOf(entry("visual-search-assets"), { level: "eco" }).description)
      .toEndWith("Give exactly one of: image_url, image_asset_id, text. Also: threshold.");
    expect(definitionOf(entry("sign-upload"), { level: "eco" }).description).toContain("Also in each of uploads: ");
  });

  test("low is only the name and summary", () => {
    const { description, inputSchema } = definitionOf(entry("asset-rename"), { level: "low" });
    expect(description).not.toContain("Also:");
    expect(inputSchema).toEqual({ type: "object", properties: {} });
  });

  test("the whole expression stays at best, good and eco, unless it has a level", () => {
    const full = parametersOf(entry("search-assets")).find((p) => p.name === "expression")!.schema;
    for (const level of ["best", "good", "eco"] as const) {
      expect(schemaOf("search-assets", "expression", { level })).toEqual(full);
    }
    const short = schemaOf("search-assets", "expression", { level: "best", parameters: { expression: "best" } });
    expect(String(short?.["description"]).length).toBeLessThan(100);
  });

  test("a parameter is raised, lowered or hidden on its own", () => {
    expect(shown("search-assets", { level: "eco", parameters: { sort_by: "good" } })).toContain("sort_by");
    expect(shown("search-assets", { level: "low", parameters: { sort_by: "max" } })).toEqual(["sort_by"]);
    const hidden = definitionOf(entry("asset-rename"), { level: "max", parameters: { from_public_id: "low" } });
    expect(hidden.inputSchema!["required"]).toEqual(["resource_type", "to_public_id"]);
    expect(hidden.description).toContain("Also: from_public_id.");
    expect(hidden.description).toStartWith(entry("asset-rename").def.description.trim());
  });

  test("every short schema is sound", () => {
    const check = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(check);
      if (node === null || typeof node !== "object") return;
      const schema = node as JsonSchema;
      if (schema["properties"] && schema["required"]) {
        for (const name of schema["required"] as string[]) {
          expect(Object.keys(schema["properties"] as object)).toContain(name);
        }
      }
      Object.values(schema).forEach(check);
    };
    for (const name of catalog.toolNames) {
      const full = inputSchemaOf(entry(name));
      for (const level of levels) {
        const { inputSchema, description } = definitionOf(entry(name), { level });
        if (!full) {
          expect(inputSchema).toBeNull();
          continue;
        }
        expect(inputSchema!["type"]).toBe("object");
        expect(inputSchema!["properties"]).toBeDefined();
        expect(inputSchema!["additionalProperties"]).toBe(full["additionalProperties"]);
        check(inputSchema);
        const text = JSON.stringify(inputSchema);
        const defs = Object.keys((inputSchema!["$defs"] ?? {}) as object);
        const used = [...text.matchAll(/"#\/\$defs\/([^"]+)"/g)].map((m) => m[1]!);
        expect(new Set(used)).toEqual(new Set(defs));
        expect(description).toMatch(/[.!?]$/);
      }
      const size = (level: Quality) => JSON.stringify(definitionOf(entry(name), { level }).inputSchema).length;
      expect(size("best")).toBeLessThanOrEqual(JSON.stringify(full).length);
      expect(size("good")).toBeLessThanOrEqual(size("best"));
      expect(size("low")).toBeLessThanOrEqual(size("eco"));
    }
  });

  test("every common and always full parameter exists", () => {
    for (const lists of [COMMON_PARAMETERS, FULL_PARAMETERS]) {
      for (const [tool, names] of Object.entries(lists)) {
        for (const name of names) expect(catalog.parameterNames(tool)).toContain(name);
      }
    }
  });

  test("the first sentence is whole", () => {
    expect(firstSentence("One. Two.")).toBe("One.");
    expect(firstSentence("Split over\ntwo lines. More.")).toBe("Split over two lines.");
    expect(firstSentence("Codes (e.g. ABC) work. More.")).toBe("Codes (e.g. ABC) work.");
    expect(firstSentence("No stop\n\nNext")).toBe("No stop");
    expect(firstSentence("Set to\n- one\n- two")).toBe("Set to");
  });
});

describe("unknown arguments", () => {
  const unknown = (tool: string, args: unknown) => unknownArguments(entry(tool), args);

  test("a misspelled or misplaced name", () => {
    const misspelled = unknown("upload-asset", { upload_request: { file: "x", overwite: false } });
    expect(misspelled).toStartWith("Unknown parameters: overwite. Valid parameters: ");
    expect(misspelled).toContain("overwrite");
    expect(unknown("asset-update", { ResourceUpdateRequest: { asset_id: "a" } }))
      .toContain("asset_id (it goes at the top level)");
    expect(unknown("sign-upload", { eager: "w_1" })).toContain("eager (it goes in uploads[].eager)");
    expect(unknown("visual-search-assets", { request: { txt: "a" } })).toContain("Unknown parameters: txt.");
  });

  test("known names, open objects and arguments of the wrong type are left to the full schema", () => {
    expect(unknown("upload-asset", { upload_request: { file: "x", eager: "w_1" } })).toBeUndefined();
    expect(unknown("visual-search-assets", { request: { text: "a", threshold: 1 } })).toBeUndefined();
    expect(unknown("sign-upload", { uploads: [{ any_parameter: 1 }] })).toBeUndefined();
    for (const args of [undefined, null, 5, [], { upload_request: null }, { upload_request: "x" }]) {
      expect(unknown("upload-asset", args)).toBeUndefined();
    }
  });
});

describe("served definitions", () => {
  type Handler = (request: unknown, ctx: unknown) => Promise<Record<string, unknown>>;
  type Listed = { name: string; description: string; inputSchema: JsonSchema; annotations: unknown; title?: string; _meta?: unknown };

  function serve(path: string) {
    const { server } = createServerForRequest(request(path), { logger: createConsoleLogger("error") });
    const handlers = (server.server as unknown as { _requestHandlers: Map<string, Handler> })._requestHandlers;
    const ctx = { mcpReq: { signal: new AbortController().signal, requestState: () => undefined } };
    const send = (method: string, params: unknown) => handlers.get(method)!({ method, params }, ctx);
    return {
      list: async () => (await send("tools/list", {}))["tools"] as Listed[],
      call: async (name: string, args: unknown) => {
        const result = await send("tools/call", { name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
        return { error: result.isError ?? false, text: result.content[0]!.text };
      },
      instructions: (server.server as unknown as { _instructions: string })._instructions,
    };
  }

  test("listed tools are short, point to describe-tool, and keep everything else", async () => {
    const full = await serve("/mcp/core").list();
    const short = await serve("/mcp/core/q_auto:eco").list();
    expect(short.map((t) => t.name)).toEqual([...full.map((t) => t.name), "describe-tool"]);
    for (const [i, tool] of full.entries()) {
      const { description, inputSchema, ...rest } = short[i]!;
      const { description: _d, inputSchema: _s, ...fullRest } = tool;
      expect(rest).toEqual(fullRest);
      expect(description).toEndWith("Full parameters: describe-tool.");
      expect(inputSchema["type"]).toBe("object");
    }
  });

  test("with :description, listed and dynamic descriptions are complete and the parameters stay at the level", async () => {
    const full = new Map((await serve("/mcp/all").list()).map((t) => [t.name, t.description.trim()]));
    for (const plain of LEVELS.filter((l) => l !== "max")) {
      const [short, described] = await Promise.all(["", ":description"].map((end) => serve(`/mcp/all/q_auto:${plain}${end}`).list()));
      for (const [i, tool] of described!.entries()) {
        const { description, ...rest } = tool;
        const { description: _d, ...shortRest } = short![i]!;
        expect(rest).toEqual(shortRest);
        if (tool.name === "describe-tool") continue;
        // The choice between parameters is a note, not a part of the description.
        const choice = choiceOf(entry(tool.name));
        expect(description).toStartWith(full.get(tool.name)!.replace(choice ? `\n\n${choice}` : "", ""));
        expect(description).toEndWith("\n\nFull parameters: describe-tool.");
        if (choice && plain !== "low") expect(description).toContain(choice);
      }
    }
  }, 30000);

  test("describe-tool and inline schemas follow :description, and search results without a schema do not", async () => {
    const PERMANENT = "Permanently deletes the specified metadata field and all its associated data.";
    for (const value of ["auto", "auto:eco", "auto:low"]) {
      for (const [end, complete] of [["", false], [":description", true]] as const) {
        const path = `/mcp/all/fl_dynamic/q_${value}${end}`;
        const described = await serve(path).call("describe-tool", { tools: [{ name: "delete-metadata-field" }] });
        expect(described.text.includes(PERMANENT)).toBe(complete);
        expect(JSON.parse(described.text)[0].input_schema.properties).toHaveProperty("external_id");
        const search = (p: string) => serve(p).call("search-tools", { search_terms: ["delete-metadata-field"] });
        expect((await search(`${path}/fl_inline_schemas:1`)).text.includes(PERMANENT)).toBe(complete);
        expect((await search(path)).text).not.toContain(PERMANENT);
      }
    }
  });

  test("without a level nothing changes", async () => {
    expect(await serve("/mcp/core/q_max").list()).toEqual(await serve("/mcp/core").list());
    expect(serve("/mcp/core").instructions).not.toContain("short definitions");
    expect(serve("/mcp/core/q_auto").instructions).toContain("short definitions");
    expect(serve("/mcp/q_auto").instructions).toContain("short definitions");
    expect(serve("/mcp/all/fl_dynamic/q_auto").instructions).not.toContain("short definitions");
  });

  test("the pointer names the tool that exists at level 1", async () => {
    const tools = await serve("/mcp/core/video,fl_dynamic:1/q_auto").list();
    expect(tools.map((t) => t.name)).not.toContain("describe-tool");
    expect(tools.find((t) => t.name === CORE)!.description)
      .toEndWith('Full parameters: cloudinary with action "describe".');
  });

  test("a shortened tool refuses an unknown parameter, and takes a hidden one", async () => {
    const args = (extra: object) => ({ resource_type: "image", RequestBody: { from_public_id: "a", to_public_id: "b", ...extra } });
    const { call } = serve("/mcp/core/q_auto:eco");
    const refused = await call("asset-rename", args({ overwite: false }));
    expect(refused.error).toBe(true);
    expect(refused.text).toContain("Unknown parameters: overwite.");
    // A hidden parameter is checked against the full schema.
    const checked = await call("asset-rename", args({ overwrite: "not a boolean" }));
    expect(checked.text).toContain("overwrite");
    expect(checked.text).not.toContain("Unknown parameters");

    const dynamic = await serve("/mcp/all/fl_dynamic/q_auto:eco")
      .call("execute-destructive", { name: "asset-rename", arguments: args({ overwite: false }) });
    expect(dynamic.error).toBe(true);
    expect(dynamic.text).toContain("Unknown parameters: overwite.");
  });

  type Described = { name: string; description?: string; execute_with?: string; call?: string; input_schema?: JsonSchema; parameters?: Record<string, JsonSchema> };
  const describeWith = async (path: string, tools: unknown[]) =>
    JSON.parse((await serve(path).call("describe-tool", { tools })).text) as Described[];
  const names = (d: Described) => shownIn(d.input_schema).map(([name]) => name);

  test("a listed tool is described above its level in the list", async () => {
    const [full] = await describeWith("/mcp/core/q_auto", [{ name: "asset-rename" }]);
    expect(full).toEqual({
      name: "asset-rename",
      description: entry("asset-rename").def.description,
      call: "directly",
      input_schema: inputSchemaOf(entry("asset-rename"))!,
    });
    for (const value of ["eco", "eco:description"]) {
      const path = `/mcp/core/q_auto:${value}`;
      const [byDefault, good, max] = await Promise.all([undefined, "auto:good", "max"].map(async (quality) =>
        (await describeWith(path, [{ name: "asset-rename", quality }]))[0]));
      expect(byDefault!.input_schema).toEqual(good!.input_schema!);
      expect(byDefault!.description).toBe(value === "eco" ? good!.description! : full!.description!.trim());
      expect(names(byDefault!)).toHaveLength(11);
      expect(max).toEqual(full!);
    }
    const [low] = await describeWith("/mcp/core/q_auto:low", [{ name: "asset-rename" }]);
    expect(names(low!)).toEqual(["resource_type", "from_public_id", "to_public_id"]);
  });

  test("a listed tool keeps the level of its own parameters when it is described", async () => {
    const [found] = await describeWith("/mcp/core/op_search-assets.fields,q_max/q_auto:eco", [{ name: "search-assets" }]);
    expect(Object.fromEntries(shownIn(found!.input_schema))["fields"])
      .toEqual(Object.fromEntries(shownIn(inputSchemaOf(entry("search-assets"))))["fields"]!);
  });

  test("a name every object has is an unknown tool, and the rest is still answered", async () => {
    for (const name of ["constructor", "toString", "__proto__"]) {
      const { error, text } = await serve("/mcp/core/q_auto").call("describe-tool", { tools: [{ name: "delete-asset" }, { name }] });
      expect(error).toBe(false);
      expect(text).toContain('"name":"delete-asset"');
      expect(text).toContain(`Unknown tools: ${name}`);
    }
  });

  test("one shortened parameter leaves the rest of a tool in full", async () => {
    const [full] = await serve("/mcp/op_sign-upload").list();
    const [short] = await serve("/mcp/op_sign-upload/op_sign-upload.eager,q_auto:low").list();
    const uploads = (tool: Listed) => ({ ...(tool.inputSchema["properties"] as Record<string, JsonSchema>)["uploads"], items: undefined });
    expect(uploads(full!)["minItems"]).toBe(1);
    expect(uploads(short!)).toEqual(uploads(full!));
    const [search] = await serve("/mcp/op_search-assets/op_search-assets.fields,q_auto:low").list();
    expect(search!.description).toStartWith(`${entry("search-assets").def.description.trim()}\n\nAlso: fields.`);
  });

  test("an inline schema comes with the choice between parameters at every level", async () => {
    for (const end of ["", "/q_auto", "/q_auto:eco", "/q_auto:description"]) {
      const { text } = await serve(`/mcp/all/fl_dynamic/fl_inline_schemas${end}`).call("search-tools", { search_terms: ["visual-search-assets"] });
      expect(text).toContain("Give exactly one of: image_url, image_asset_id, text.");
    }
  });

  test("a dynamic tool is described at its own level, and low as eco", async () => {
    for (const [value, count] of [["max", 11], ["auto", 11], ["auto:eco", 3], ["auto:low", 3]] as const) {
      const [found] = await describeWith(`/mcp/all/fl_dynamic/q_${value}`, [{ name: "asset-rename" }]);
      expect(found!.execute_with).toBe("execute-destructive");
      expect(names(found!)).toHaveLength(count);
    }
    const [own] = await describeWith("/mcp/all/fl_dynamic/q_auto:eco/op_asset-rename.type,q_max", [{ name: "asset-rename" }]);
    expect(names(own!)).toContain("type");
  });

  test("quality is for one entry, and the same tool can appear at two", async () => {
    const found = await describeWith("/mcp/all/fl_dynamic/q_auto:eco", [
      { name: "asset-rename", quality: "max" },
      { name: "asset-rename", quality: "auto:eco" },
      { name: "asset-rename", quality: "max", parameters: ["type"] },
      { name: "search-assets", parameters: ["sort_by"] },
      { name: "search-assets", parameters: ["sort_by"], quality: "auto:good" },
      { name: "delete-asset" },
    ]);
    expect(found.map((f) => f.name)).toEqual(["asset-rename", "asset-rename", "search-assets", "search-assets", "delete-asset"]);
    expect(names(found[0]!)).toHaveLength(11);
    expect(names(found[1]!)).toHaveLength(3);
    const [full, good] = [found[2]!, found[3]!].map((f) => JSON.stringify(f.parameters!["sort_by"]).length);
    expect(good!).toBeLessThan(full!);
  });

  test("describe takes only its own values", async () => {
    for (const quality of ["auto:low", "auto:max", "80"]) {
      const result = await serve("/mcp/core/q_auto").call("describe-tool", { tools: [{ name: "asset-rename", quality }] });
      expect(result.error).toBe(true);
    }
  });

  test("search is the same at every level, and inline schemas follow it", async () => {
    const search = async (path: string, name = "search-tools") =>
      (await serve(path).call(name, { search_terms: ["upload"] })).text;
    const plain = await search("/mcp/all/fl_dynamic");
    for (const value of ["max", "auto", "auto:eco", "auto:low"]) {
      expect(await search(`/mcp/all/fl_dynamic/q_${value}`)).toBe(plain);
    }
    const full = await search("/mcp/all/fl_dynamic.inline_schemas:all");
    const eco = await search("/mcp/all/fl_dynamic.inline_schemas:all/q_auto:eco");
    expect(eco.length).toBeLessThan(full.length / 5);
    expect(await search("/mcp/all/fl_dynamic.inline_schemas:all/q_auto:low")).toBe(eco);
    expect(eco).toContain("Also: ");
  });

  test("output schemas stay whole", async () => {
    const outputs = async (path: string) =>
      (await serve(path).list()).filter((t) => t.name !== "describe-tool").map((t) => (t as { outputSchema?: unknown }).outputSchema);
    expect(await outputs("/mcp/core/fl_output_schemas/q_auto:eco")).toEqual(await outputs("/mcp/core/fl_output_schemas"));
  });
});
