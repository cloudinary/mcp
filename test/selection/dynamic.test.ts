import { describe, expect, test } from "bun:test";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import type { CloudinaryCore } from "../../src/core.ts";
import {
  type CatalogEntry,
  ToolCatalog,
} from "../../src/mcp-server/selection/catalog.ts";
import {
  dynamicInstructions,
  type DynamicOptions,
  registerDynamicMode,
} from "../../src/mcp-server/selection/dynamic.ts";
import { PUBLIC_TOOLS } from "../../src/mcp-server/selection/groups.ts";
import { inputOf, inputSchemaOf, parametersOf } from "../../src/mcp-server/selection/parameters.ts";
import type { InlineSchemas } from "../../src/mcp-server/selection/selection.ts";
import { isPublicCall } from "../../src/mcp-server/selection/server.ts";

type Registered = {
  description: string;
  annotations: Record<string, unknown>;
  call: (args: Record<string, unknown>) => Promise<CallToolResult>;
};

const catalog = ToolCatalog.load();

// Entries whose tool records the call instead of reaching the API.
function entries(names: string[], calls: string[]): CatalogEntry[] {
  return names.map((name) => {
    const entry = catalog.get(name);
    if (!entry) throw new Error(name);
    const tool = async () => {
      calls.push(name);
      return { content: [{ type: "text" as const, text: `ran ${name}` }] };
    };
    return { ...entry, def: { ...entry.def, tool } as CatalogEntry["def"] };
  });
}

function register(
  names: string[],
  options: Partial<DynamicOptions> = {},
) {
  const calls: string[] = [];
  const tools = new Map<string, Registered>();
  const server = {
    registerTool(
      name: string,
      config: { annotations: Record<string, unknown>; description: string },
      handler: (args: unknown, ctx: unknown) => Promise<CallToolResult>,
    ) {
      tools.set(name, {
        annotations: config.annotations,
        description: config.description,
        call: (args) =>
          handler(args, { mcpReq: { signal: new AbortController().signal } }),
      });
    },
  } as unknown as McpServer;
  // The stubbed tools never use the client.
  const getSDK = () => ({}) as CloudinaryCore;
  registerDynamicMode(server, entries(names, calls), getSDK, {
    level: 2,
    ...options,
  });
  return { tools, calls };
}

function textOf(result: CallToolResult): string {
  const [item] = result.content;
  if (item?.type !== "text") throw new Error("expected text");
  return item.text;
}

const MIXED = ["get-tx-reference", "search-assets", "create-folder", "delete-folder"];
const READ = ["get-tx-reference", "search-assets"];

describe("level 2: an executor per tier", () => {
  test("registers search, describe and the executors in use", () => {
    expect([...register(MIXED).tools.keys()]).toEqual([
      "search-tools",
      "describe-tool",
      "execute-read",
      "execute-write",
      "execute-destructive",
    ]);
    expect([...register(READ).tools.keys()]).toEqual([
      "search-tools",
      "describe-tool",
      "execute-read",
    ]);
  });

  test("each executor carries its tier's hints", () => {
    const { tools } = register(MIXED);
    expect(tools.get("execute-read")?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(tools.get("execute-write")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(tools.get("execute-destructive")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  test("search names the executor of each tool", async () => {
    const { tools } = register(MIXED);
    const found = JSON.parse(textOf(await tools.get("search-tools")!.call({})));
    expect(found.map((f: { execute_with: string }) => f.execute_with)).toEqual([
      "execute-read",
      "execute-read",
      "execute-write",
      "execute-destructive",
    ]);
  });
});

describe("tool names in the executors", () => {
  const STYLES = ["create_folder", "createFolder", "CreateFolder", "CREATE-FOLDER", "mcp__cld__create_folder"];

  test("every style runs the tool, at every level", async () => {
    const executors = { 1: "cloudinary", 2: "execute-write", 3: "execute" } as const;
    for (const level of [1, 2, 3] as const) {
      const { tools, calls } = register(MIXED, { level });
      for (const name of STYLES) {
        const args = { name, arguments: { folder: "a" }, ...(level === 1 ? { action: "execute" } : {}) };
        expect(textOf(await tools.get(executors[level])!.call(args))).toBe("ran create-folder");
      }
      expect(calls).toHaveLength(STYLES.length);
    }
  });

  test("a style does not pass the tier or the selection", async () => {
    const { tools, calls } = register(MIXED);
    const read = async (name: string) =>
      textOf(await tools.get("execute-read")!.call({ name, arguments: { folder: "a" } }));
    expect(await read("deleteFolder")).toBe(
      "Tool delete-folder is destructive. Call it with execute-destructive, not execute-read.",
    );
    // A tool of the catalog that this connection does not serve.
    for (const name of ["deleteAsset", "xcreate-folder", "", "__"]) expect(await read(name)).toStartWith(`Unknown tool: ${name}.`);
    expect(calls).toEqual([]);
  });
});

describe("level 3: one executor", () => {
  test("registers search, describe and execute", () => {
    expect([...register(MIXED, { level: 3 }).tools.keys()]).toEqual([
      "search-tools",
      "describe-tool",
      "execute",
    ]);
  });

  test("the executor is marked for the most dangerous tool it can run", () => {
    expect(register(MIXED, { level: 3 }).tools.get("execute")?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(register(READ, { level: 3 }).tools.get("execute")?.annotations)
      .toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  test("runs a tool of any tier and refuses one that is not selected", async () => {
    const { tools, calls } = register(MIXED, { level: 3 });
    const execute = tools.get("execute")!;
    expect(textOf(await execute.call({ name: "get-tx-reference" }))).toBe(
      "ran get-tx-reference",
    );
    expect(
      textOf(
        await execute.call({ name: "delete-folder", arguments: { folder: "f" } }),
      ),
    ).toBe("ran delete-folder");
    const refused = await execute.call({ name: "delete-asset" });
    expect(refused.isError).toBe(true);
    expect(calls).toEqual(["get-tx-reference", "delete-folder"]);
  });

  test("invalid arguments are refused before the tool runs", async () => {
    const { tools, calls } = register(MIXED, { level: 3 });
    const result = await tools.get("execute")!.call({
      name: "delete-folder",
      arguments: { folder: 5 },
    });
    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
  });
});

describe("level 1: one tool", () => {
  test("registers a single tool marked for what it can run", () => {
    const { tools } = register(MIXED, { level: 1 });
    expect([...tools.keys()]).toEqual(["cloudinary"]);
    expect(tools.get("cloudinary")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  test("search, describe and execute go through it", async () => {
    const { tools, calls } = register(MIXED, { level: 1 });
    const tool = tools.get("cloudinary")!;

    const found = JSON.parse(
      textOf(await tool.call({ action: "search", search_terms: ["delete"] })),
    );
    expect(found.map((f: { name: string }) => f.name)).toEqual(["delete-folder"]);
    expect(found[0].execute_with).toBe("cloudinary");

    const described = JSON.parse(
      textOf(await tool.call({ action: "describe", tools: [{ name: "create-folder" }] })),
    );
    expect(described[0].input_schema.type).toBe("object");

    expect(
      textOf(await tool.call({ action: "execute", name: "get-tx-reference" })),
    ).toBe("ran get-tx-reference");
    expect(calls).toEqual(["get-tx-reference"]);
  });

  test("an action without what it needs is an error", async () => {
    const tool = register(MIXED, { level: 1 }).tools.get("cloudinary")!;
    expect((await tool.call({ action: "describe" })).isError).toBe(true);
    expect((await tool.call({ action: "execute" })).isError).toBe(true);
  });
});

describe("search terms", () => {
  async function names(term: string) {
    const { tools } = register(catalog.toolNames);
    const result = await tools.get("search-tools")!.call({
      search_terms: [term],
    });
    return (JSON.parse(textOf(result)) as { name: string }[]).map((f) =>
      f.name
    );
  }

  test("a space matches like a dash", async () => {
    expect(await names("upload presets")).toEqual(await names("upload-presets"));
  });

  test("the description and an empty search name the groups on demand", async () => {
    const groups = "assets (folders), transformations (delivery)";
    const { tools } = register(["create-folder", "delete-folder", "get-tx-reference"]);
    const search = tools.get("search-tools")!;
    expect(search.description).toContain(`Groups: ${groups}.`);
    const result = await search.call({ search_terms: ["rtmp"] });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain('No match for "rtmp"');
    expect(textOf(result)).toContain(`${groups}.`);

    const single = register(["create-folder"], { level: 1 }).tools.get("cloudinary")!;
    expect(single.description).toContain("assets (folders)");
    expect(textOf(await single.call({ action: "search", search_terms: ["rtmp"] }))).toContain("assets (folders)");
  });

  test("an underscore matches like a dash", async () => {
    const dashed = await names("upload-presets");
    expect(dashed.length).toBeGreaterThan(0);
    expect(await names("upload_presets")).toEqual(dashed);
    expect(await names("Upload_Presets")).toEqual(dashed);
  });

  test("a term with underscores finds tools named with dashes", async () => {
    expect(await names("video_analysis")).toContain("get-video-analysis-job");
  });

  test("a tool is found by its name in every style", async () => {
    for (const term of ["searchFolders", "SearchFolders", "searchfolders", "mcp__cld__search_folders"]) {
      expect(await names(term)).toEqual(["search-folders"]);
    }
  });

  test("a group is found the way the description writes it", async () => {
    const streams = await names("video:live-streams");
    expect(streams.length).toBeGreaterThan(0);
    expect(await names("video (live-streams)")).toEqual(streams);
  });

  test("a term does not match across two words", async () => {
    expect(await names("videos")).not.toContain("get-streaming-profile");
  });
});

describe("describe", () => {
  test("a tool named many times is answered once, at every level", async () => {
    const requests = Array.from({ length: 300 }, () => ({ name: "upload-asset" }));
    const calls = [
      ["describe-tool", { level: 2 }, { tools: requests }],
      ["describe-tool", { level: 3 }, { tools: requests }],
      ["cloudinary", { level: 1 }, { action: "describe", tools: requests }],
    ] as const;
    for (const [tool, options, args] of calls) {
      const { tools } = register(["upload-asset"], options);
      const described = JSON.parse(textOf(await tools.get(tool)!.call(args)));
      expect(described).toHaveLength(1);
    }
  });

  type Request = { name: string; parameters?: string[] };
  const describeAll = (requests: Request[]) =>
    register(catalog.toolNames).tools.get("describe-tool")!.call({ tools: requests });
  const describeOk = async (requests: Request[]) =>
    JSON.parse(textOf(await describeAll(requests)));

  test("the whole definition, without indentation", async () => {
    const text = textOf(await describeAll([{ name: "asset-rename" }]));
    expect(text).not.toContain("\n  ");
    const entry = catalog.get("asset-rename")!;
    expect(JSON.parse(text)).toEqual([{
      name: "asset-rename",
      description: entry.def.description,
      execute_with: "execute-destructive",
      input_schema: inputSchemaOf(entry),
    }]);
  });

  test("only the parameters named, by path and without the tool description", async () => {
    const [found] = await describeOk([{ name: "upload-asset", parameters: ["eager", "publicId"] }]);
    expect(Object.keys(found)).toEqual(["name", "execute_with", "parameters"]);
    expect(Object.keys(found.parameters)).toEqual(["eager", "public_id"]);
    expect(found.parameters["eager"].description.length).toBeGreaterThan(20);
  });

  test("a list, alternatives and a direct parameter", async () => {
    const found = await describeOk([
      { name: "sign-upload", parameters: ["eager"] },
      { name: "visual-search-assets", parameters: ["text", "threshold"] },
      { name: "list-images", parameters: ["prefix"] },
      { name: "add-collection-assets", parameters: ["RequestBody"] },
    ]);
    expect(found.map((f: { parameters: object }) => Object.keys(f.parameters))).toEqual([
      ["uploads[].eager"],
      ["text", "threshold"],
      ["prefix"],
      ["RequestBody"],
    ]);
  });

  test("a path finds its parameter, and a name found twice returns both", async () => {
    const [byPath, twice, wrapper] = await describeOk([
      { name: "upload-asset", parameters: ["upload_request.eager"] },
      { name: "create-transformation", parameters: ["transformation"] },
      { name: "asset-rename", parameters: ["RequestBody"] },
    ]);
    expect(Object.keys(wrapper.parameters)).toContain("to_public_id");
    expect(Object.keys(wrapper.parameters)).not.toContain("resource_type");
    expect(Object.keys(byPath.parameters)).toEqual(["eager"]);
    expect(Object.keys(twice.parameters)).toEqual(["transformation", "create_request.transformation"]);
  });

  test("a parameter that refers to a shared definition brings it", async () => {
    const [rule] = await describeOk([{ name: "create-metadata-rule", parameters: ["condition"] }]);
    expect(rule.$defs).toBeDefined();
    const [upload] = await describeOk([{ name: "upload-asset", parameters: ["eager"] }]);
    expect(upload.$defs).toBeUndefined();
  });

  test("requests for the same tool are merged", async () => {
    const parts = await describeOk([
      { name: "upload-asset", parameters: ["eager"] },
      { name: "upload-asset", parameters: ["tags", "eager"] },
    ]);
    expect(parts).toHaveLength(1);
    expect(Object.keys(parts[0].parameters)).toEqual(["eager", "tags"]);
    for (const requests of [
      [{ name: "upload-asset" }, { name: "upload-asset", parameters: ["eager"] }],
      [{ name: "upload-asset", parameters: ["eager"] }, { name: "upload-asset" }],
      [{ name: "upload-asset", parameters: [] }],
    ]) {
      const whole = await describeOk(requests);
      expect(whole).toHaveLength(1);
      expect(whole[0].input_schema).toBeDefined();
    }
  });

  test("an unknown parameter names the valid ones, and the rest is still answered", async () => {
    const failed = await describeAll([{ name: "asset-rename", parameters: ["nope"] }]);
    expect(failed.isError).toBe(true);
    expect(textOf(failed)).toContain("Unknown parameters of asset-rename: nope");
    expect(textOf(failed)).toContain("to_public_id");

    const partly = await describeAll([
      { name: "asset-rename", parameters: ["nope", "overwrite"] },
      { name: "no-such-tool" },
    ]);
    expect(partly.isError).toBeUndefined();
    const [json, tools, parameters] = textOf(partly).split("\n\n");
    expect(Object.keys(JSON.parse(json!)[0].parameters)).toEqual(["overwrite"]);
    expect(tools).toBe("Unknown tools: no-such-tool");
    expect(parameters).toStartWith("Unknown parameters of asset-rename: nope.");
  });

  test("a request body that takes nothing is not a parameter", () => {
    const names = (tool: string) => parametersOf(catalog.get(tool)!).map((p) => p.name);
    expect(names("list-live-streams")).not.toContain("request");
    expect(names("asset-rename")).toContain("overwrite");
  });

  test("alternatives share a parameter only when it is the same", () => {
    for (const name of catalog.toolNames) {
      const seen = new Map<string, unknown>();
      for (const object of inputOf(catalog.get(name)!)?.body?.objects ?? []) {
        for (const [parameter, schema] of Object.entries(object["properties"] as object)) {
          if (seen.has(parameter)) expect(schema).toEqual(seen.get(parameter));
          seen.set(parameter, schema);
        }
      }
    }
  });
});

describe("search results", () => {
  test("every result shows its full module name, without indentation", async () => {
    const { tools } = register(catalog.toolNames);
    const text = textOf(await tools.get("search-tools")!.call({ search_terms: ["video"] }));
    expect(text).not.toContain("\n");
    const found = JSON.parse(text) as { name: string; module: string; description: string }[];
    for (const f of found) {
      expect(catalog.get(f.name)!.subModules).toEqual([f.module]);
      expect(`${f.name} ${f.module} ${f.description}`.toLowerCase()).toContain("video");
    }
  });
});

describe("inline schemas", () => {
  const ALL = catalog.toolNames;

  async function search(inlineSchemas: InlineSchemas | undefined, terms?: string[]) {
    const { tools } = register(ALL, { inlineSchemas });
    const result = await tools.get("search-tools")!.call(
      terms ? { search_terms: terms } : {},
    );
    return JSON.parse(textOf(result)) as { input_schema?: unknown }[];
  }

  test("off by default", async () => {
    const found = await search(undefined, ["asset"]);
    expect(found.some((f) => "input_schema" in f)).toBe(false);
  });

  test("only as many of the first hits as asked for carry a schema", async () => {
    for (const [value, count] of [[1, 1], [5, 5], [1000, Infinity], ["all", Infinity]] as const) {
      const found = await search(value, ["asset"]);
      expect(found.length).toBeGreaterThan(5);
      expect(found.map((f) => "input_schema" in f)).toEqual(
        found.map((_, rank) => rank < count),
      );
    }
  });

  test("a listing with no terms carries none", async () => {
    const found = await search("all");
    expect(found.length).toBe(ALL.length);
    expect(found.some((f) => "input_schema" in f)).toBe(false);
  });
});

describe("instructions", () => {
  test("each level names its own tools", () => {
    expect(dynamicInstructions(1, false)).toContain("the cloudinary tool");
    expect(dynamicInstructions(2, false)).toContain("execute-destructive");
    expect(dynamicInstructions(3, false)).toContain("Call execute with");
    expect(dynamicInstructions(3, false)).not.toContain("execute-read");
  });

  test("the wording says whether some tools are listed directly", () => {
    expect(dynamicInstructions(2, true)).toContain("Some tools");
    expect(dynamicInstructions(2, false)).toContain("not listed directly");
  });
});

describe("calls that need no credentials", () => {
  test("every public tool is in the catalog", () => {
    for (const name of PUBLIC_TOOLS) expect(catalog.get(name)).toBeDefined();
  });

  test("a public tool called by name", () => {
    expect(isPublicCall("get-tx-reference")).toBe(true);
  });

  test("search and describe at levels 2 and 3", () => {
    expect(isPublicCall("search-tools", { search_terms: ["upload"] })).toBe(true);
    expect(isPublicCall("describe-tool", { tools: [{ name: "upload-asset" }] })).toBe(true);
  });

  test("the level 1 tool only for search and describe", () => {
    expect(isPublicCall("cloudinary", { action: "search" })).toBe(true);
    expect(isPublicCall("cloudinary", { action: "describe" })).toBe(true);
    expect(isPublicCall("cloudinary", { action: "execute", name: "get-tx-reference" })).toBe(false);
    expect(isPublicCall("cloudinary", {})).toBe(false);
    expect(isPublicCall("cloudinary")).toBe(false);
  });

  test("executors are never public, whatever they run", () => {
    for (const executor of ["execute", "execute-read", "execute-write", "execute-destructive"]) {
      expect(isPublicCall(executor, { name: "get-tx-reference" })).toBe(false);
    }
  });

  test("other tools and unknown names", () => {
    expect(isPublicCall("search-assets")).toBe(false);
    expect(isPublicCall("sign-upload")).toBe(false);
    expect(isPublicCall("nope")).toBe(false);
  });
});
