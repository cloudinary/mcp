import { describe, expect, test } from "bun:test";
import * as z from "zod";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { type CatalogEntry, ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import {
  inputOf,
  inputSchemaOf,
  type JsonSchema,
  nestArguments,
  propertiesOf,
} from "../../src/mcp-server/selection/parameters.ts";
import { validateArguments } from "../../src/mcp-server/selection/quality.ts";
import { createServerForRequest } from "../../src/mcp-server/selection/server.ts";

const catalog = ToolCatalog.load();
const entry = (name: string): CatalogEntry => catalog.get(name)!;
const nest = (tool: string, args: unknown) => nestArguments(entry(tool), args);
const schemaOf = (tool: string) => inputSchemaOf(entry(tool))!;
const validate = (e: CatalogEntry, args: unknown, strict = false) =>
  validateArguments(e, args, z.object(e.def.args!)["~standard"].validate, strict);

// Returns a value a schema accepts.
function sample(schema: JsonSchema, root: JsonSchema): unknown {
  const ref = schema["$ref"] as string | undefined;
  if (ref) return sample((root["$defs"] as Record<string, JsonSchema>)[ref.split("/").pop()!]!, root);
  if ("const" in schema) return schema["const"];
  if (schema["enum"]) return (schema["enum"] as unknown[])[0];
  const options = (schema["anyOf"] ?? schema["oneOf"]) as JsonSchema[] | undefined;
  if (options) return sample(options[0]!, root);
  const parts = schema["allOf"] as JsonSchema[] | undefined;
  if (parts) return Object.assign({}, ...parts.map((part) => sample(part, root)));
  switch ([schema["type"]].flat()[0]) {
    case "object": {
      const required = (schema["required"] ?? []) as string[];
      return Object.fromEntries(
        propertiesOf(schema).filter(([name]) => required.includes(name)).map(([name, p]) => [name, sample(p, root)]),
      );
    }
    case "array":
      return Array.from({ length: Math.max(1, Number(schema["minItems"] ?? 1)) }, () => sample((schema["items"] ?? {}) as JsonSchema, root));
    case "boolean":
      return true;
    case "integer":
    case "number":
      return Math.max(1, Number(schema["minimum"] ?? 1)) <= Number(schema["maximum"] ?? Infinity)
        ? Math.max(1, Number(schema["minimum"] ?? 1))
        : schema["maximum"];
    default:
      return schema["format"] === "date-time" ? "2026-01-01T00:00:00Z" : schema["format"] === "date" ? "2026-01-01" : "https://a.b/c";
  }
}

// The same call wrapped and flat, for each alternative of the body.
function bothForms(e: CatalogEntry) {
  const input = inputOf(e);
  if (!input?.body) return [];
  const { generated, body } = input;
  const others = Object.fromEntries(
    propertiesOf(generated).filter(([name]) => name !== body.wrapper).map(([name, p]) => [name, sample(p, generated)]),
  );
  return body.objects.map((object) => {
    const all = propertiesOf(object).map(([name, p]) => [name, sample(p, generated)] as const);
    const kept = all.filter(([name]) => !body.moved.has(name));
    return {
      wrapped: { ...others, [body.wrapper]: Object.fromEntries(all) },
      flat: {
        ...others,
        ...Object.fromEntries(all.filter(([name]) => body.moved.has(name))),
        ...(kept.length > 0 ? { [body.wrapper]: Object.fromEntries(kept) } : {}),
      },
    };
  });
}

describe("every tool", () => {
  test("shows no wrapper, except for a name used twice", () => {
    const left = catalog.toolNames.filter((name) => {
      const input = inputOf(entry(name));
      return input?.body && input.body.wrapper in (input.flat["properties"] as object);
    });
    expect(left.toSorted()).toEqual(["create-transformation", "update-metadata-field", "update-upload-preset"]);
  });

  test("a flat and a wrapped call reach the generated code the same", async () => {
    let checked = 0;
    const invalid: string[] = [];
    for (const name of catalog.toolNames) {
      for (const { wrapped, flat } of bothForms(entry(name))) {
        expect(nest(name, wrapped)).toEqual({ args: wrapped });
        expect(nest(name, flat)).toEqual({ args: wrapped, problem: undefined });
        const direct = await z.object(entry(name).def.args!).safeParseAsync(wrapped);
        if (!direct.success) {
          invalid.push(`${name}: ${z.prettifyError(direct.error)}`);
          continue;
        }
        for (const strict of [false, true]) {
          expect(await validate(entry(name), wrapped, strict)).toMatchObject({ value: direct.data });
          expect(await validate(entry(name), flat, strict)).toMatchObject({ value: direct.data });
        }
        checked++;
      }
    }
    expect(invalid).toEqual([]);
    expect(checked).toBeGreaterThan(60);
  });

  test("the flat schema is sound", () => {
    for (const name of catalog.toolNames) {
      const schema = inputSchemaOf(entry(name));
      if (!schema) continue;
      const names = propertiesOf(schema).map(([n]) => n);
      for (const required of (schema["required"] ?? []) as string[]) expect(names).toContain(required);
      expect(schema["anyOf"]).toBeUndefined();
    }
  });
});

describe("the flat schema", () => {
  test("mandatory in a mandatory wrapper is mandatory", () => {
    expect(schemaOf("asset-rename")["required"]).toEqual(["resource_type", "from_public_id", "to_public_id"]);
  });

  test("a name used twice stays in its wrapper", () => {
    const { properties, required } = schemaOf("create-transformation") as { properties: Record<string, JsonSchema>; required: string[] };
    expect(Object.keys(properties)).toContain("allowed_for_strict");
    expect(propertiesOf(properties["create_request"]).map(([n]) => n)).toEqual(["transformation"]);
    expect(required).toEqual(["transformation", "create_request"]);
    expect(schemaOf("update-upload-preset")["required"]).toEqual(["name"]);
  });

  test("a body that takes nothing is not shown", () => {
    expect(propertiesOf(schemaOf("list-live-streams")).map(([n]) => n)).not.toContain("request");
  });

  test("a list stays", () => {
    expect(inputOf(entry("sign-upload"))!.flat).toBe(inputOf(entry("sign-upload"))!.generated);
  });
});

describe("a call", () => {
  test("flat and wrapped parameters are combined", () => {
    expect(nest("asset-update", { asset_id: "a", tags: "x", ResourceUpdateRequest: { context: "y" } }).args)
      .toEqual({ asset_id: "a", ResourceUpdateRequest: { tags: "x", context: "y" } });
  });

  test("a parameter given twice must have one value", () => {
    const twice = (tags: string) => nest("asset-update", { asset_id: "a", tags: "x", ResourceUpdateRequest: { tags } });
    expect(twice("x").problem).toBeUndefined();
    expect(twice("y").problem).toStartWith("Different values for tags:");
  });

  test("an optional wrapper with nothing in it is left out", () => {
    const [id] = propertiesOf(schemaOf("test-trigger"))[0]!;
    expect(nest("test-trigger", { [id]: "a" })).toEqual({ args: { [id]: "a" } });
  });

  test("a body may be left out when nothing in it is mandatory", async () => {
    expect(await validate(entry("search-assets"), undefined)).toHaveProperty("value");
    expect(await validate(entry("search-assets"), {})).toEqual(await validate(entry("search-assets"), { request: {} }));
  });

  test("exactly one of the alternatives", async () => {
    const problem = async (args: object) => (await validate(entry("visual-search-assets"), args)).issues?.[0]?.message;
    const choice = "Give exactly one of: image_url, image_asset_id, text.";
    expect(await problem({ text: "a", threshold: 0.5 })).toBeUndefined();
    expect(await problem({})).toBe(choice);
    expect(await problem({ threshold: 0.5 })).toBe(choice);
    expect(await problem({ text: "a", image_url: "https://a.b/c" })).toBe(choice);
    // A wrapped call is taken as before.
    expect(await problem({ request: { text: "a", image_url: "https://a.b/c" } })).toBeUndefined();
  });

  test("a problem names the parameter without its wrapper", async () => {
    const paths = async (tool: string, args: object) => (await validate(entry(tool), args)).issues?.map((i) => i.path);
    expect(await paths("upload-asset", { resource_type: "image" })).toEqual([["file"]]);
    expect(await paths("create-transformation", { transformation: "a" })).toEqual([["create_request", "transformation"]]);
  });

  test("arguments of the wrong type are left to the validation", async () => {
    for (const args of [null, 5, [], { upload_request: null }, { upload_request: "x", file: "y" }]) {
      expect(nest("upload-asset", args).args).toEqual(args === null ? { upload_request: {} } : args);
    }
    expect((await validate(entry("upload-asset"), { upload_request: "x", file: "y" })).issues).toBeDefined();
  });
});

describe("served tools", () => {
  type Tool = { inputSchema: { "~standard": { validate: (value: unknown) => Promise<{ value?: unknown; issues?: { message: string }[] }> } } };
  type Handler = (request: unknown, ctx: unknown) => Promise<{ tools?: { name: string; inputSchema: JsonSchema; description: string }[]; content?: { text: string }[] }>;
  const serve = (path: string) => {
    const { server } = createServerForRequest(new Request(`http://localhost${path}`), { logger: createConsoleLogger("error") });
    const handlers = (server.server as unknown as { _requestHandlers: Map<string, Handler> })._requestHandlers;
    const ctx = { mcpReq: { signal: new AbortController().signal, requestState: () => undefined } };
    return {
      tools: (server as unknown as { _registeredTools: Record<string, Tool> })._registeredTools,
      send: (method: string, params: unknown) => handlers.get(method)!({ method, params }, ctx),
    };
  };

  test("are listed flat, and take both forms, at every level and in every preset", async () => {
    const flat = { asset_id: "a", tags: "x" };
    const wrapped = { asset_id: "a", ResourceUpdateRequest: { tags: "x" } };
    for (const path of ["/mcp", "/mcp/core/q_max", "/mcp/core/q_auto:eco", "/mcp/core/q_auto:low", "/mcp/claude", "/mcp/chatgpt"]) {
      const { tools, send } = serve(path);
      const listed = (await send("tools/list", {})).tools!.find((t) => t.name === "asset-update");
      if (!listed) continue;
      expect(JSON.stringify(listed.inputSchema)).not.toContain("ResourceUpdateRequest");
      const check = tools["asset-update"]!.inputSchema["~standard"].validate;
      expect((await check(flat)).value).toEqual((await check(wrapped)).value);
      expect((await check(flat)).issues).toBeUndefined();
    }
  });

  test("the choice is in the description at every level", async () => {
    for (const path of ["/mcp/core", "/mcp/core/q_auto:eco"]) {
      const listed = (await serve(path).send("tools/list", {})).tools!.find((t) => t.name === "visual-search-assets")!;
      expect(listed.description).toContain("Give exactly one of: image_url, image_asset_id, text.");
    }
  });

  test("describe-tool takes the name in any style and as a client shows it", async () => {
    const describeTool = async (names: string[]) =>
      (await serve("/mcp/core/q_auto").send("tools/call", {
        name: "describe-tool",
        arguments: { tools: names.map((name) => ({ name })) },
      })).content![0]!.text;
    const found = JSON.parse(await describeTool(["mcp__cld__asset-rename", "mcp__cld__asset_rename", "asset-rename", "AssetRename"])) as { name: string }[];
    expect(found.map((f) => f.name)).toEqual(["asset-rename"]);
    expect(await describeTool(["mcp__cld__no-such-tool"])).toBe("Unknown tools: mcp__cld__no-such-tool");
  });
});
