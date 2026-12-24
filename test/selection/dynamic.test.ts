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
import { isPublicCall } from "../../src/mcp-server/selection/server.ts";

type Registered = {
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
      config: { annotations: Record<string, unknown> },
      handler: (args: unknown, ctx: unknown) => Promise<CallToolResult>,
    ) {
      tools.set(name, {
        annotations: config.annotations,
        call: (args) =>
          handler(args, { mcpReq: { signal: new AbortController().signal } }),
      });
    },
  } as unknown as McpServer;
  // The stubbed tools never use the client.
  const getSDK = () => ({}) as CloudinaryCore;
  registerDynamicMode(server, entries(names, calls), getSDK, {
    level: 2,
    inlineSchemas: false,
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
      "search_tools",
      "describe_tool",
      "execute_read",
      "execute_write",
      "execute_destructive",
    ]);
    expect([...register(READ).tools.keys()]).toEqual([
      "search_tools",
      "describe_tool",
      "execute_read",
    ]);
  });

  test("each executor carries its tier's hints", () => {
    const { tools } = register(MIXED);
    expect(tools.get("execute_read")?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(tools.get("execute_write")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(tools.get("execute_destructive")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
  });

  test("search names the executor of each tool", async () => {
    const { tools } = register(MIXED);
    const found = JSON.parse(textOf(await tools.get("search_tools")!.call({})));
    expect(found.map((f: { execute_with: string }) => f.execute_with)).toEqual([
      "execute_read",
      "execute_read",
      "execute_write",
      "execute_destructive",
    ]);
  });
});

describe("level 3: one executor", () => {
  test("registers search, describe and execute", () => {
    expect([...register(MIXED, { level: 3 }).tools.keys()]).toEqual([
      "search_tools",
      "describe_tool",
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
      textOf(await tool.call({ action: "describe", tool_names: ["create-folder"] })),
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
    const result = await tools.get("search_tools")!.call({
      search_terms: [term],
    });
    return (JSON.parse(textOf(result)) as { name: string }[]).map((f) =>
      f.name
    );
  }

  test("an underscore matches like a dash", async () => {
    const dashed = await names("upload-presets");
    expect(dashed.length).toBeGreaterThan(0);
    expect(await names("upload_presets")).toEqual(dashed);
    expect(await names("Upload_Presets")).toEqual(dashed);
  });

  test("a term with underscores finds tools named with dashes", async () => {
    expect(await names("video_analysis")).toContain("get-video-analysis-job");
  });
});

describe("describe", () => {
  test("a tool named many times is answered once, at every level", async () => {
    const names = Array.from({ length: 300 }, () => "upload-asset");
    const calls = [
      ["describe_tool", { level: 2 }, { tool_names: names }],
      ["describe_tool", { level: 3 }, { tool_names: names }],
      ["cloudinary", { level: 1 }, { action: "describe", tool_names: names }],
    ] as const;
    for (const [tool, options, args] of calls) {
      const { tools } = register(["upload-asset"], options);
      const described = JSON.parse(textOf(await tools.get(tool)!.call(args)));
      expect(described).toHaveLength(1);
    }
  });
});

describe("inline schemas", () => {
  const ALL = catalog.toolNames;

  async function search(inlineSchemas: boolean, terms?: string[]) {
    const { tools } = register(ALL, { inlineSchemas });
    const result = await tools.get("search_tools")!.call(
      terms ? { search_terms: terms } : {},
    );
    return JSON.parse(textOf(result)) as { input_schema?: unknown }[];
  }

  test("off by default", async () => {
    const found = await search(false, ["asset"]);
    expect(found.some((f) => "input_schema" in f)).toBe(false);
  });

  test("only the first five hits of a search carry a schema", async () => {
    const found = await search(true, ["asset"]);
    expect(found.length).toBeGreaterThan(5);
    expect(found.map((f) => "input_schema" in f)).toEqual(
      found.map((_, rank) => rank < 5),
    );
  });

  test("a listing with no terms carries none", async () => {
    const found = await search(true);
    expect(found.length).toBe(ALL.length);
    expect(found.some((f) => "input_schema" in f)).toBe(false);
  });
});

describe("instructions", () => {
  test("each level names its own tools", () => {
    expect(dynamicInstructions(1, false)).toContain("the cloudinary tool");
    expect(dynamicInstructions(2, false)).toContain("execute_destructive");
    expect(dynamicInstructions(3, false)).toContain("Call execute with");
    expect(dynamicInstructions(3, false)).not.toContain("execute_read");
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
    expect(isPublicCall("search_tools", { search_terms: ["upload"] })).toBe(true);
    expect(isPublicCall("describe_tool", { tool_names: ["upload-asset"] })).toBe(true);
  });

  test("the level 1 tool only for search and describe", () => {
    expect(isPublicCall("cloudinary", { action: "search" })).toBe(true);
    expect(isPublicCall("cloudinary", { action: "describe" })).toBe(true);
    expect(isPublicCall("cloudinary", { action: "execute", name: "get-tx-reference" })).toBe(false);
    expect(isPublicCall("cloudinary", {})).toBe(false);
    expect(isPublicCall("cloudinary")).toBe(false);
  });

  test("executors are never public, whatever they run", () => {
    for (const executor of ["execute", "execute_read", "execute_write", "execute_destructive"]) {
      expect(isPublicCall(executor, { name: "get-tx-reference" })).toBe(false);
    }
  });

  test("other tools and unknown names", () => {
    expect(isPublicCall("search-assets")).toBe(false);
    expect(isPublicCall("sign-upload")).toBe(false);
    expect(isPublicCall("nope")).toBe(false);
  });
});
