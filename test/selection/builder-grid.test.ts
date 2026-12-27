import { describe, expect, test } from "bun:test";
import { type BuilderState, buildPath, resolve, type SelectionManifest, stateOf } from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";

const manifest: SelectionManifest = JSON.parse(JSON.stringify(buildManifest(ToolCatalog.load(), "0.0.0")));
const modules = Object.entries(manifest.modules).map(([m, subs]) => ({ m, subs, all: Object.values(subs).flat() }));

type Mark = "L" | "D" | "O";
// The state of a path with some tools set to listed, on demand or off, as a click in the builder does.
function click(path: string, tools: string[], mark: Mark): BuilderState {
  const s = stateOf(manifest, path);
  for (const n of tools) {
    s.listed.delete(n);
    s.demand.delete(n);
    if (mark === "L") s.listed.add(n);
    if (mark === "D") s.demand.add(n);
  }
  delete s.preset;
  return s;
}
const names = (path: string) => path.slice(5).split(/[/,]/).filter((w) => w && !/^(fl|f)_/.test(w)).length;
const key = (path: string) => { const r = resolve(manifest, path); return [...r.named].sort().join() + "|" + [...r.dynamic].sort().join(); };
const built = (path: string, tools: string[], mark: Mark) => buildPath(manifest, click(path, tools, mark)).path;

describe("one click from a preset", () => {
  const STARTS = ["/mcp", "/mcp/core", "/mcp/all", "/mcp/claude", "/mcp/chatgpt", "/mcp/all,fl_dynamic", "/mcp/video", "/mcp/asset-management"];
  const TOOLS = ["delete-asset", "upload-asset", "search-assets", "configure-mcp", "analyze-captioning", "create-live-stream"];
  for (const start of STARTS) {
    test(start, () => {
      const groups = [...modules.map((x) => x.all), ...modules.flatMap((x) => Object.values(x.subs)), ...TOOLS.map((n) => [n])];
      for (const tools of groups) {
        for (const mark of ["L", "D", "O"] as const) {
          const state = click(start, tools, mark);
          const b = buildPath(manifest, state);
          if (b.empty) continue;
          expect(b.verified).toBe(true);
          // Stable: the path read back builds the same path.
          expect(buildPath(manifest, stateOf(manifest, b.path)).path).toBe(b.path);
          // Short.
          expect(names(b.path)).toBeLessThanOrEqual(12);
          expect(b.path.length).toBeLessThanOrEqual(200);
          // No component can be dropped.
          const comps = b.path.slice(5).split("/");
          for (let i = 0; comps.length > 1 && i < comps.length; i++) {
            const without = "/mcp/" + comps.filter((_, j) => j !== i).join("/");
            let same = false;
            try { same = key(without) === key(b.path); } catch { /* not a path */ }
            expect(same && without).toBe(false);
          }
        }
      }
    }, 30000);
  }
});

describe("known cases", () => {
  const sm = modules.find((x) => x.m === "structured-metadata")!.all;
  const video = modules.find((x) => x.m === "video")!.all;
  const analysis = modules.find((x) => x.m === "analysis")!.all;
  const prompts = manifest.modules["generation"]!["video-prompts"]!;
  const generation = modules.find((x) => x.m === "generation")!.all;

  test("a module off after it was listed next to the default", () => {
    expect(built("/mcp/core/structured-metadata/op_configure-mcp/all,fl_dynamic", sm, "O"))
      .toBe("/mcp/default/op_configure-mcp/-m_structured-metadata");
  });
  test("the default with one tool off", () => {
    expect(built("/mcp", ["delete-asset"], "O")).toBe("/mcp/default,-op_delete-asset");
  });
  test("the default with a module off", () => {
    expect(built("/mcp", video, "O")).toBe("/mcp/-m_video");
  });
  test("core plus a module that holds a preset of the same name", () => {
    expect(built("/mcp/core", analysis, "L")).toBe("/mcp/core/m_analysis");
  });
  test("a module without one of its parts", () => {
    const state = click("/mcp/all", [], "O");
    state.listed = new Set(generation.filter((n) => !prompts.includes(n)));
    expect(buildPath(manifest, state).path).toBe("/mcp/generation:image/generation:video");
  });
  test("a general preset wins over a client preset with the same tools", () => {
    expect(built("/mcp/chatgpt", ["delete-asset"], "O")).toBe("/mcp/core,-op_delete-asset");
    expect(built("/mcp", generation, "L")).toBe("/mcp/default/generation");
  });
  test("a sub-module instead of its module without two tools", () => {
    expect(built("/mcp/core", manifest.modules["analysis"]!["image"]!, "L")).toBe("/mcp/core/analysis:image");
  });
  test("any preset is a starting point, at every level", () => {
    const collections = modules.find((x) => x.m === "collections")!.all;
    for (const [start, tools, mark, path] of [
      ["/mcp/video", collections, "L", "/mcp/video/collections"],
      ["/mcp/video", ["list-video-elements"], "O", "/mcp/video,-op_list-video-elements"],
      ["/mcp/video", ["upload-asset"], "L", "/mcp/video/op_upload-asset"],
      ["/mcp/asset-management", ["delete-asset"], "O", "/mcp/asset-management,-op_delete-asset"],
      ["/mcp/claude", ["delete-asset"], "O", "/mcp/claude,-op_delete-asset"],
    ] as const) {
      for (const [quality, suffix] of [["max", ""], ["eco", "/q_auto:eco"], ["good", "/q_auto"]] as const) {
        expect(buildPath(manifest, { ...click(start, [...tools], mark), quality, qualities: {} }).path).toBe(path + suffix);
      }
    }
  });
});
