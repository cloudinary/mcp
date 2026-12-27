import { describe, expect, test } from "bun:test";
import { requestForms, type SelectionManifest } from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import { policyFromFlags, resolveSelection } from "../../src/mcp-server/selection/server.ts";
import fixture from "./builder-fixture.json";

const manifest: SelectionManifest = JSON.parse(JSON.stringify(buildManifest(ToolCatalog.load(), "0.0.0")));
const paths = [...new Set([...fixture.fixed, ...fixture.random].map((c) => c.path))].filter((p) => p !== "/mcp");

// What the server serves for a request.
const served = (url: string, headers: Record<string, string> = {}) =>
  resolveSelection(new Request(`http://localhost${url}`, { headers }), policyFromFlags({}));

describe("requestForms", () => {
  test("nothing to send for the bare /mcp", () => {
    expect(requestForms(manifest, "/mcp")).toBeUndefined();
  });

  test("plain parameters for simple selections", () => {
    expect(requestForms(manifest, "/mcp/core/x_destructive")).toEqual({
      query: "?preset=core&exclude=destructive",
      headers: { "cloudinary-preset": "core", "cloudinary-exclude": "destructive" },
    });
    expect(requestForms(manifest, "/mcp/all/readonly")).toEqual({
      query: "?preset=all&readonly=true",
      headers: { "cloudinary-preset": "all", "cloudinary-readonly": "true" },
    });
    expect(requestForms(manifest, "/mcp/default/fl_dynamic:1")).toEqual({
      query: "?preset=default&mode=dynamic:1",
      headers: { "cloudinary-preset": "default", "cloudinary-mcp-mode": "dynamic:1" },
    });
  });

  test("a flag keeps its value", () => {
    expect(requestForms(manifest, "/mcp/all/fl_dynamic.inline_schemas:all")).toEqual({
      query: "?preset=all&mode=dynamic&features=inline_schemas:all",
      headers: { "cloudinary-preset": "all", "cloudinary-mcp-mode": "dynamic", "cloudinary-features": "inline_schemas:all" },
    });
  });

  test("a quality of the whole selection is plain, one of a component is not", () => {
    expect(requestForms(manifest, "/mcp/core/q_auto:eco")).toEqual({
      query: "?preset=core&quality=auto:eco",
      headers: { "cloudinary-preset": "core", "cloudinary-quality": "auto:eco" },
    });
    expect(requestForms(manifest, "/mcp/core/q_auto:eco:description")?.query).toBe("?preset=core&quality=auto:eco:description");
    expect(requestForms(manifest, "/mcp/core,q_auto:eco/op_search-assets.expression,q_max")?.query)
      .toBe("?select=core,q_auto:eco/op_search-assets.expression,q_max");
  });

  test("the full syntax when a component has no plain form", () => {
    expect(requestForms(manifest, "/mcp/core/video,fl_dynamic")).toEqual({
      query: "?select=core/video,fl_dynamic",
      headers: { "cloudinary-select": "core/video,fl_dynamic" },
    });
  });

  test(`query and headers serve what the path serves, for ${paths.length} selections`, () => {
    for (const path of paths) {
      const forms = requestForms(manifest, path)!;
      const want = served(path);
      expect(served("/mcp" + forms.query)).toEqual(want);
      expect(served("/mcp", forms.headers)).toEqual(want);
    }
  });
});
