import { afterEach, describe, expect, test } from "bun:test";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import {
  Policy,
  type PolicyOptions,
} from "../../src/mcp-server/selection/policy.ts";
import {
  createPolicy,
  policyFromFlags,
  resolveSelection,
} from "../../src/mcp-server/selection/server.ts";
import { createMCPServer } from "../../src/mcp-server/server.ts";

const catalog = ToolCatalog.load();

function serve(
  url: string | undefined,
  options: PolicyOptions = {},
  headers: Record<string, string> = {},
) {
  const req = url === undefined
    ? undefined
    : new Request(`http://localhost${url}`, { headers });
  return resolveSelection(req, new Policy(options, catalog));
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

describe("limit on tools", () => {
  const limit = "t_core/x_destructive";
  const allowed = serve("/mcp/t_core/x_destructive").tools;

  test("no policy changes nothing", () => {
    expect(serve("/mcp/t_all/fl_dynamic.public")).toEqual(
      resolveSelection(
        new Request("http://localhost/mcp/t_all/fl_dynamic.public"),
      ),
    );
  });

  test("a wider request is cut down to the limit, without an error", () => {
    expect(serve("/mcp/t_all", { limit }).tools).toEqual(allowed);
    expect(serve("/mcp?preset=all", { limit }).tools).toEqual(allowed);
    expect(serve("/mcp/op_delete-asset", { limit }).tools).toEqual([]);
  });

  test("a narrower request stays as it is", () => {
    expect(serve("/mcp/op_create-folder", { limit }).tools).toEqual([
      "create-folder",
    ]);
  });

  test("a header cannot widen it, with or without a URL selection", () => {
    const header = { "cloudinary-preset": "all" };
    expect(serve("/mcp", { limit }, header).tools).toEqual(allowed);
    expect(serve("/mcp/t_all", { limit }, header).tools).toEqual(allowed);
  });

  test("named and dynamic parts are both cut down", () => {
    const r = serve("/mcp/t_core/t_all,fl_dynamic", { limit });
    expect(r.named).toEqual(allowed);
    expect(r.dynamic).toEqual([]);
  });

  test("a limit of excludes only removes from every tool", () => {
    const r = serve("/mcp/t_all", { limit: "x_write" });
    expect(r.tools).toEqual(serve("/mcp/t_all/x_write").tools);
  });

  test("with no request every allowed tool is served", () => {
    expect(serve(undefined).tools).toEqual(catalog.toolNames);
    expect(serve(undefined, { limit }).tools).toEqual(allowed);
  });

  test("an invalid limit fails when the policy is built", () => {
    expect(errorOf(() => new Policy({ limit: "m_nope" }, catalog)).code).toBe(
      "unknown_module",
    );
    expect(errorOf(() => new Policy({ limit: "f_csv" }, catalog)).code).toBe(
      "invalid_component",
    );
  });
});

describe("empty limit", () => {
  afterEach(() => {
    delete process.env["CLOUDINARY_MCP_LIMIT"];
  });

  test("a blank limit is refused", () => {
    expect(errorOf(() => new Policy({ limit: "" }, catalog)).code).toBe(
      "invalid_component",
    );
    expect(errorOf(() => new Policy({ limit: "  " }, catalog)).code).toBe(
      "invalid_component",
    );
  });

  test("a blank limit from the flag or the environment is refused", () => {
    expect(errorOf(() => policyFromFlags({ limit: "" })).code).toBe(
      "invalid_component",
    );
    process.env["CLOUDINARY_MCP_LIMIT"] = "";
    expect(errorOf(() => policyFromFlags({})).code).toBe("invalid_component");
  });

  test("no limit at all is still allowed", () => {
    expect(serve("/mcp/all").tools.length).toBe(catalog.toolNames.length);
  });
});

describe("limit on flags", () => {
  test("a limit that names no flag allows every flag", () => {
    const r = serve("/mcp/fl_dynamic:3.public.inline_schemas", {
      limit: "t_core",
    });
    expect(r.mode).toBe("dynamic");
    expect(r.level).toBe(3);
    expect(r.public).toBe(true);
    expect(r.features).toEqual(["inline_schemas"]);
  });

  test("a dynamic flag without a level allows every level", () => {
    for (const limit of ["fl_dynamic", "all/fl_dynamic", "fl_dynamic:1.dynamic"]) {
      expect(serve("/mcp/fl_dynamic", { limit }).level).toBe(2);
      expect(serve("/mcp/fl_dynamic:1", { limit }).level).toBe(1);
      expect(serve("/mcp/fl_dynamic:3", { limit }).level).toBe(3);
      expect(serve("/mcp", { limit }).mode).toBe("dynamic");
    }
  });

  test("the default falls back to a dynamic level the limit allows", () => {
    for (const url of ["/mcp", "/mcp/default", "/mcp/default/x_destructive"]) {
      const one = serve(url, { limit: "fl_dynamic:1" });
      expect(one.mode).toBe("dynamic");
      expect(one.level).toBe(1);
      expect(one.dynamic.length).toBeGreaterThan(0);
      expect(serve(url, { limit: "fl_dynamic:3.dynamic:1" }).level).toBe(3);
      expect(serve(url, { limit: "fl_dynamic:1.dynamic:2" }).level).toBe(2);
    }
    expect(serve("/mcp", { limit: "fl_dynamic:1" }).named)
      .toEqual(serve("/mcp/core").tools);
  });

  test("the default is listed only when the limit allows no dynamic level", () => {
    for (const limit of ["fl_public", "all/fl_output_schemas"]) {
      for (const url of ["/mcp", "/mcp/default"]) {
        const r = serve(url, { limit });
        expect(r.mode).toBe("named");
        expect(r.dynamic).toEqual([]);
        expect(r.tools).toEqual(serve("/mcp/core").tools);
      }
    }
  });

  test("a dynamic flag in the request does not fall back", () => {
    for (const url of ["/mcp/fl_dynamic", "/mcp/default/fl_dynamic:2", "/mcp/default/video,fl_dynamic"]) {
      for (const limit of ["fl_dynamic:1", "fl_public"]) {
        expect(errorOf(() => serve(url, { limit })).code).toBe("mode_not_available");
      }
    }
  });

  test("only the named dynamic levels are allowed", () => {
    const limit = "fl_dynamic:2";
    expect(serve("/mcp/fl_dynamic", { limit }).level).toBe(2);
    const e = errorOf(() => serve("/mcp/fl_dynamic:3", { limit }));
    expect(e.code).toBe("mode_not_available");
    expect(e.valid).toEqual(["named", "dynamic:2"]);
    expect(serve("/mcp/fl_dynamic:3", { limit: "fl_dynamic:1.dynamic:3" }).level)
      .toBe(3);
  });

  test("a per-component dynamic flag is refused too", () => {
    const e = errorOf(() =>
      serve("/mcp/t_core/m_analysis,fl_dynamic", { limit: "fl_public" })
    );
    expect(e.code).toBe("mode_not_available");
  });

  test("a forbidden feature is ignored and a forbidden public is off", () => {
    const r = serve("/mcp/t_core/fl_public.inline_schemas.insiders", {
      limit: "fl_insiders",
    });
    expect(r.public).toBe(false);
    expect(r.features).toEqual(["insiders"]);
  });

  test("a limit may name both modes", () => {
    const limit = "t_core/fl_dynamic.code";
    expect(serve("/mcp/t_all/fl_dynamic", { limit }).mode).toBe("dynamic");
    expect(
      errorOf(() => serve("/mcp/fl_code", { limit }, {})).message,
    ).toContain("not available on this server");
  });

  test("named mode is always allowed", () => {
    expect(serve("/mcp/core", { limit: "fl_dynamic" }).mode).toBe("named");
  });
});

describe("forced settings", () => {
  test("forced features are on for every request", () => {
    expect(serve("/mcp", { features: ["inline_schemas"] }).features).toEqual([
      "inline_schemas",
    ]);
    expect(
      serve("/mcp/fl_inline_schemas", { features: ["Inline-Schemas"] }).features,
    ).toEqual(["inline_schemas"]);
    expect(
      serve("/mcp/core", { limit: "fl_public", features: ["insiders"] }).features,
    ).toEqual(["insiders"]);
  });

  test("a request's number of inline schemas wins over the forced one", () => {
    const features = ["inline_schemas:3"];
    expect(serve("/mcp", { features }).inlineSchemas).toBe(3);
    expect(serve("/mcp/fl_inline_schemas:all", { features }).inlineSchemas).toBe("all");
    expect(serve("/mcp/fl_inline_schemas:5", { features }).inlineSchemas).toBe(5);
    expect(serve("/mcp/fl_inline_schemas:all", { features, limit: "fl_dynamic" }).inlineSchemas).toBe(3);
    expect(serve("/mcp/fl_inline_schemas:all", { limit: "fl_dynamic" }).inlineSchemas).toBeUndefined();
    expect(serve("/mcp/fl_inline_schemas:all", { limit: "fl_dynamic.inline_schemas" }).inlineSchemas).toBe("all");
  });

  test("a request without a number of inline schemas gets the forced one", () => {
    const features = ["inline_schemas:3"];
    expect(serve("/mcp/fl_inline_schemas", { features }).inlineSchemas).toBe(3);
    expect(serve("/mcp/fl_inline_schemas:1/fl_inline_schemas", { features }).inlineSchemas).toBe(3);
    expect(serve("/mcp/fl_inline_schemas", { features: ["inline_schemas"] }).inlineSchemas).toBe(5);
    expect(serve("/mcp/fl_inline_schemas").inlineSchemas).toBe(5);
  });

  test("a limit cannot set the number of inline schemas", () => {
    expect(errorOf(() => new Policy({ limit: "all/fl_inline_schemas:3" }, catalog)).message)
      .toContain("A limit cannot set a value for inline_schemas");
  });

  test("an unknown forced feature fails when the policy is built", () => {
    expect(errorOf(() => new Policy({ features: ["csv"] }, catalog)).code).toBe(
      "unknown_flag",
    );
  });

  test("a forced level makes every request dynamic at that level", () => {
    for (const url of ["/mcp", "/mcp/t_all/fl_dynamic:1", "/mcp/t_core/all,fl_dynamic"]) {
      const r = serve(url, { forcedLevel: 3 });
      expect(r.mode).toBe("dynamic");
      expect(r.level).toBe(3);
      expect(r.named).toEqual([]);
      expect(r.dynamic).toEqual(r.tools);
    }
  });

  test("dynamic mode is not served when the limit removes all of its tools", () => {
    const r = serve("/mcp/core/all,fl_dynamic", { limit: "t_core/fl_dynamic" });
    expect(r.mode).toBe("named");
    expect(r.dynamic).toEqual([]);
    expect(r.named).toEqual(serve("/mcp/t_core").tools);
  });

  test("a forced level stays dynamic under a limit", () => {
    const r = serve("/mcp/core/all,fl_dynamic", { limit: "t_core", forcedLevel: 3 });
    expect(r.mode).toBe("dynamic");
    expect(r.dynamic).toEqual(r.tools);
  });
});

describe("server filters as caps", () => {
  test("a tool list caps the selection", () => {
    const tools = ["delete-asset", "create-folder"];
    expect(serve("/mcp/t_all", { tools }).tools).toEqual(tools);
    expect(serve("/mcp/t_all/x_destructive", { tools }).tools).toEqual([
      "create-folder",
    ]);
  });

  // The server filters named tools itself; the policy must agree with it.
  const filters = [
    { scopes: ["librarian" as const] },
    { scopes: ["admin" as const] },
    { annotationFilter: { readOnlyHint: true } },
    { annotationFilter: { destructiveHint: true, readOnlyHint: false } },
    { scopes: ["builder" as const], annotationFilter: { idempotentHint: true } },
  ];
  for (const filter of filters) {
    test(`matches the server for ${JSON.stringify(filter)}`, () => {
      const { toolMap } = createMCPServer({
        logger: createConsoleLogger("error"),
        dynamic: true,
        ...filter,
      });
      const served = serve("/mcp/t_all", filter).tools;
      expect(served).toEqual(
        catalog.toolNames.filter((name) => toolMap.has(name)),
      );
      expect(served.length).toBeGreaterThan(0);
    });
  }

  test("the server's dynamic option becomes a forced level 3", () => {
    const policy = createPolicy({ dynamic: true });
    const r = resolveSelection(new Request("http://localhost/mcp"), policy);
    expect(r.mode).toBe("dynamic");
    expect(r.level).toBe(3);
  });

  test("empty filters cap nothing", () => {
    const policy = createPolicy({ allowedTools: [], scopes: [], annotationFilter: {} });
    expect(resolveSelection(undefined, policy).tools).toEqual(catalog.toolNames);
  });
});

describe("mode from the environment", () => {
  const ENV = "CLOUDINARY_MCP_MODE";
  const saved = process.env[ENV];
  const resolve = (flags: Parameters<typeof policyFromFlags>[0]) =>
    resolveSelection(new Request("http://localhost/mcp"), policyFromFlags(flags));

  afterEach(() => {
    if (saved === undefined) delete process.env[ENV];
    else process.env[ENV] = saved;
  });

  test("CLOUDINARY_MCP_MODE=dynamic serves dynamic mode at level 3", () => {
    process.env[ENV] = " dynamic ";
    const r = resolve({});
    expect(r.mode).toBe("dynamic");
    expect(r.level).toBe(3);
  });

  test("the --mode flag wins over the environment", () => {
    process.env[ENV] = "bad";
    expect(resolve({ mode: "dynamic" }).mode).toBe("dynamic");
  });

  test("an unknown value is refused", () => {
    process.env[ENV] = "bad";
    expect(() => policyFromFlags({})).toThrow(
      'CLOUDINARY_MCP_MODE must be one of dynamic; got "bad".',
    );
  });

  test("no flag and no environment forces nothing", () => {
    delete process.env[ENV];
    const r = resolve({});
    expect(r.level).toBe(2);
    expect(r.named.length).toBe(41);
  });
});
