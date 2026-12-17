import { afterEach, describe, expect, test } from "bun:test";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import {
  policyFromFlags,
  resolveSelection,
} from "../../src/mcp-server/selection/server.ts";
import fixture from "./builder-fixture.json";

const paths = [...new Set([...fixture.fixed, ...fixture.random].map((c) => c.path))];

// The text after /mcp/, or "default" for the bare /mcp.
const selectOf = (path: string) => path === "/mcp" ? "default" : path.slice("/mcp/".length);

const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as SelectionError;
  }
  throw new Error("did not throw");
};

afterEach(() => {
  delete process.env["CLOUDINARY_MCP_SELECT"];
});

describe("--select", () => {
  test(`serves what the URL serves, for ${paths.length} selections`, () => {
    for (const path of paths) {
      const byUrl = resolveSelection(new Request(`http://localhost${path}`), policyFromFlags({}));
      expect({ path, ...resolveSelection(undefined, policyFromFlags({ select: selectOf(path) })) })
        .toEqual({ path, ...byUrl });
    }
  });

  test("takes the path with or without /mcp/", () => {
    const a = resolveSelection(undefined, policyFromFlags({ select: "core,fl_dynamic/f_csv" }));
    expect(resolveSelection(undefined, policyFromFlags({ select: "/mcp/core,fl_dynamic/f_csv" }))).toEqual(a);
    expect(a.mode).toBe("dynamic");
    expect(a.format).toBe("csv");
  });

  test("CLOUDINARY_MCP_SELECT, with the option taking precedence", () => {
    process.env["CLOUDINARY_MCP_SELECT"] = "core";
    const core = resolveSelection(undefined, policyFromFlags({}));
    expect(core.named).toHaveLength(41);
    expect(resolveSelection(undefined, policyFromFlags({ select: "all" })).named).toHaveLength(128);
  });

  test("without it, the default is served", () => {
    const r = resolveSelection(undefined, policyFromFlags({}));
    expect(r).toEqual(resolveSelection(new Request("http://localhost/mcp")));
    expect(r.named).toHaveLength(41);
    expect(r.dynamic).toHaveLength(87);
  });

  test("an SSE path selects as /mcp does", () => {
    const at = (path: string, headers: Record<string, string> = {}) =>
      resolveSelection(new Request(`http://localhost${path}`, { headers }));
    for (const sel of ["", "/core", "/all,fl_dynamic", "/core/m_video/f_csv"]) {
      expect(at(`/sse${sel}`)).toEqual(at(`/mcp${sel}`));
    }
    expect(at("/sse", { "cloudinary-preset": "core" })).toEqual(at("/mcp/core"));
    expect(at("/sse?select=core")).toEqual(at("/mcp/core"));
  });

  test("stays within --limit", () => {
    const r = resolveSelection(undefined, policyFromFlags({ select: "all", limit: "core" }));
    expect(r.named).toHaveLength(41);
  });

  test("bad values fail when the policy is built", () => {
    expect(errorOf(() => policyFromFlags({ select: " " })).code).toBe("invalid_component");
    expect(errorOf(() => policyFromFlags({ select: "nonsense" }))).toBeInstanceOf(SelectionError);
    expect(errorOf(() => policyFromFlags({ select: "all/fl_code" })).code).toBe("mode_not_available");
  });
});
