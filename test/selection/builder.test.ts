import { describe, expect, test } from "bun:test";
import {
  type BuilderState,
  buildPath,
  LEVELS,
  QUALITIES,
  resolve,
  type SelectionManifest,
  stateOf,
} from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import fixture from "./builder-fixture.json";

const catalog = ToolCatalog.load();
// Through JSON, as a page receives it.
const manifest: SelectionManifest = JSON.parse(
  JSON.stringify(buildManifest(catalog, "0.0.0")),
);
const names = manifest.tools.map((t) => t.name);

type Packed = (typeof fixture.fixed)[number]["state"];

// A fixture state: one character per tool, L listed, D on demand, O off.
function unpack(p: Packed): BuilderState {
  const at = (v: string) => new Set(fixture.names.filter((_, i) => p.st[i] === v));
  return {
    listed: at("L"),
    demand: at("D"),
    readonly: p.readonly,
    noDestructive: p.noDestructive,
    level: p.level as BuilderState["level"],
    format: p.format as BuilderState["format"],
    inline: p.inline,
    outs: p.outs,
    quality: "max",
    qualities: {},
  };
}

const sorted = (s: Iterable<string>) => [...s].sort();

// The path serves exactly what the state asks for.
function expectServes(state: BuilderState, path: string) {
  const built = buildPath(manifest, state);
  const r = resolve(manifest, path);
  expect(sorted(r.named)).toEqual(sorted(built.wantL));
  expect(sorted(r.dynamic)).toEqual(sorted(built.wantD));
  expect(r.format).toBe(state.format);
  if (built.wantD.size) expect(r.level).toBe(state.level);
  expect(r.features.includes("output_schemas")).toBe(state.outs);
  if (built.wantD.size) expect(r.features.includes("inline_schemas")).toBe(state.inline);
}

describe("buildPath", () => {
  test("the fixture's tool order is the catalog's", () => {
    expect(fixture.names).toEqual(names);
  });

  describe("writes the expected path for fixed selections", () => {
    for (const c of fixture.fixed) {
      test(c.input, () => {
        const built = buildPath(manifest, unpack(c.state));
        expect(built.path).toBe(c.path);
        expect(built.verified).toBe(true);
        expectServes(unpack(c.state), built.path);
      });
    }
  });

  test("writes the expected path for random module-shaped states", () => {
    for (const c of fixture.random) {
      const built = buildPath(manifest, unpack(c.state));
      expect(built.path).toBe(c.path);
      expect(built.verified).toBe(true);
    }
  }, 30000);

  test("the flags of the whole selection share one component", () => {
    const state = { ...stateOf(manifest, "/mcp/core"), inline: true, outs: true, public: true };
    const built = buildPath(manifest, state);
    expect(built.path).toBe("/mcp/core/fl_inline_schemas.output_schemas.public");
    expect(built.verified).toBe(true);
    const back = stateOf(manifest, built.path);
    expect([back.inline, back.outs, back.public]).toEqual([true, true, true]);
    expect(buildPath(manifest, back).path).toBe(built.path);
  });

  test("the number of inline schemas survives a pasted path", () => {
    for (const [given, written] of [["", ""], [":5", ":5"], [":3", ":3"], [":all", ":all"]]) {
      const state = stateOf(manifest, `/mcp/all/fl_dynamic/fl_inline_schemas${given}`);
      const { path } = buildPath(manifest, state);
      expect(path).toEndWith(`inline_schemas${written}`);
      expect(stateOf(manifest, path).inline).toEqual(state.inline);
    }
  });

  test("a module at the level of every tool is written without its own q_", () => {
    const path = "/mcp/video/collections/q_auto:eco";
    expect(buildPath(manifest, { ...stateOf(manifest, path), qualities: {} }).path).toBe(path);
  });

  test("a parameter in full needs no component once its tool is in full", () => {
    const state = stateOf(manifest, "/mcp/core/op_search-assets.expression,q_max/q_auto:eco");
    const built = buildPath(manifest, { ...state, quality: "max", qualities: { "search-assets": { level: "max", parameters: { expression: "max" } } } });
    expect([built.path, built.verified]).toEqual(["/mcp/core", true]);
  });

  describe("a pasted path keeps every q_", () => {
    // What each path is written back as; the same path when there is one value.
    for (const [given, written = given] of [
      ["/mcp/q_auto"],
      ["/mcp/q_auto:good", "/mcp/q_auto"],
      ["/mcp/core/q_auto:max", "/mcp/core"],
      ["/mcp/core,q_auto:eco", "/mcp/core/q_auto:eco"],
      ["/mcp/claude,q_auto:low", "/mcp/claude/q_auto:low"],
      ["/mcp/core/readonly/f_csv/q_auto:best"],
      ["/mcp/core/q_auto:good:description", "/mcp/core/q_auto:description"],
      ["/mcp/core/q_auto:low:description"],
      ["/mcp/core,q_auto:eco:description/all,fl_dynamic/q_auto:eco"],
      ["/mcp/core/op_upload-asset,q_auto:eco:description/q_auto:eco"],
      ["/mcp/core,q_auto:eco/all,fl_dynamic,q_auto:low", "/mcp/core,q_auto:eco/all,fl_dynamic/q_auto:low"],
      ["/mcp/core,q_auto:eco/all,fl_dynamic", "/mcp/core,q_auto:eco/all,fl_dynamic"],
      ["/mcp/core/op_upload-asset,q_auto:eco"],
      ["/mcp/core/assets,q_auto:eco"],
      ["/mcp/core/assets,q_auto:eco/q_auto"],
      ["/mcp/core/assets:manage,q_auto:low/q_auto:eco"],
      ["/mcp/core/assets,q_auto:eco/assets:manage,q_auto:low"],
      ["/mcp/core/assets,q_auto:eco/op_upload-asset,q_auto:best"],
      ["/mcp/assets,q_auto:eco/core", "/mcp/core"],
      ["/mcp/all/m_video,q_auto:low"],
      ["/mcp/core/all,fl_dynamic/m_video,fl_dynamic,q_auto:low", "/mcp/default/m_video,fl_dynamic,q_auto:low"],
      ["/mcp/core/op_upload-asset,q_max/q_auto:eco"],
      ["/mcp/core/op_search-assets.expression,q_auto:low"],
      ["/mcp/core/op_search-assets.expression,q_max/q_auto:eco"],
      ["/mcp/op_search-assets.expression,q_auto:low"],
      ["/mcp/all,fl_dynamic:3/op_upload-asset,fl_dynamic:3,q_auto:low", undefined],
    ] as [string, string?][]) {
      test(given, () => {
        const built = buildPath(manifest, stateOf(manifest, given));
        expect(built.verified).toBe(true);
        expect(resolve(manifest, built.path).quality).toEqual(resolve(manifest, given).quality);
        if (written !== given || !given.includes(":3")) expect(built.path).toBe(written);
        expect(buildPath(manifest, stateOf(manifest, built.path)).path).toBe(built.path);
      });
    }

    test("random levels of modules, sub-modules and tools", () => {
      let seed = 11;
      const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      const modules = Object.values(manifest.modules);
      for (let i = 0; i < 60; i++) {
        const state = stateOf(manifest, ["/mcp", "/mcp/core", "/mcp/all", "/mcp/all/readonly"][i % 4]!);
        state.quality = QUALITIES[next(QUALITIES.length)]!;
        state.qualities = {};
        for (let j = next(3); j >= 0; j--) {
          const subs = Object.values(modules[next(modules.length)]!);
          const tools = next(2) ? subs.flat() : subs[next(subs.length)]!;
          const level = QUALITIES[next(QUALITIES.length)]!;
          for (const n of tools) state.qualities[n] = { level };
        }
        const built = buildPath(manifest, state);
        expect(built.verified).toBe(true);
        const r = resolve(manifest, built.path);
        expect(new Set(r.named)).toEqual(new Set(resolve(manifest, ["/mcp", "/mcp/core", "/mcp/all", "/mcp/all/readonly"][i % 4]!).named));
        for (const n of r.tools) expect(r.quality?.[n]?.level ?? "max").toBe(state.qualities[n]?.level ?? state.quality);
        expect(built.comps.length).toBeLessThan(12);
      }
    }, 30000);

    test("random levels of parameters", () => {
      let seed = 5;
      const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      const withParameters = names.filter((n) => catalog.parameterNames(n).length > 0);
      for (let i = 0; i < 60; i++) {
        const state = stateOf(manifest, ["/mcp", "/mcp/core/video,fl_dynamic", "/mcp/all/-m_analysis", "/mcp/all/readonly"][i % 4]!);
        state.quality = QUALITIES[next(QUALITIES.length)]!;
        state.qualities = Object.fromEntries(Array.from({ length: 1 + next(5) }, () => {
          const name = withParameters[next(withParameters.length)]!, known = catalog.parameterNames(name);
          const level = next(2) ? state.quality! : QUALITIES[next(QUALITIES.length)]!;
          return [name, { level, parameters: { [known[next(known.length)]!]: LEVELS[next(LEVELS.length)]! } }];
        }));
        const built = buildPath(manifest, state);
        expect(built.verified).toBe(true);
        expect(buildPath(manifest, stateOf(manifest, built.path)).path).toBe(built.path);
      }
    }, 30000);

    test("random levels, tool by tool", () => {
      let seed = 7;
      const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      for (let i = 0; i < 60; i++) {
        const state = stateOf(manifest, ["/mcp", "/mcp/core/video,fl_dynamic", "/mcp/all/-m_analysis", "/mcp/all/readonly"][i % 4]!);
        state.quality = QUALITIES[next(QUALITIES.length)]!;
        state.qualities = Object.fromEntries(Array.from({ length: next(6) }, () => [names[next(names.length)]!, { level: QUALITIES[next(QUALITIES.length)]! }]));
        const built = buildPath(manifest, state);
        expect(built.verified).toBe(true);
        const r = resolve(manifest, built.path);
        for (const n of r.tools) expect(r.quality?.[n]?.level ?? "max").toBe(state.qualities[n]?.level ?? state.quality);
      }
    }, 30000);
  });

  test("random tools, levels and parameters come back from their path", () => {
    let seed = 29;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T>(list: readonly T[]) => list[next(list.length)]!;
    const starts = ["/mcp", ...Object.keys(manifest.presets).map((p) => `/mcp/${p}`)];
    const groups = Object.values(manifest.modules).flatMap((subs) => [Object.values(subs).flat(), ...Object.values(subs)]);
    for (let i = 0; i < 60; i++) {
      const state = stateOf(manifest, pick(starts));
      for (const n of pick(groups)) {
        state.listed.delete(n);
        state.demand.delete(n);
        pick([state.listed, state.demand]).add(n);
      }
      state.quality = pick(QUALITIES);
      const level = pick(QUALITIES);
      state.qualities = Object.fromEntries(pick(groups).map((n) => {
        const known = catalog.parameterNames(n);
        return [n, { level, ...(known.length && next(2) ? { parameters: { [pick(known)]: pick(LEVELS) } } : {}) }];
      }));
      const { path } = buildPath(manifest, state);
      const r = resolve(manifest, path);
      expect(sorted(r.named)).toEqual(sorted(state.listed));
      expect(sorted(r.dynamic)).toEqual(sorted(state.demand));
      for (const n of r.tools) {
        const { level: wanted, parameters = {} } = state.qualities[n] ?? { level: state.quality };
        const served = r.quality?.[n] ?? { level: "max" };
        expect(served.level).toBe(wanted);
        // A parameter in full is no setting on a tool in full.
        const own = Object.entries(parameters).filter(([, q]) => q !== "max" || wanted !== "max");
        expect(served.parameters ?? {}).toEqual(Object.fromEntries(own));
      }
      expect(buildPath(manifest, stateOf(manifest, path)).path).toBe(path);
    }
  }, 30000);

  test("public alone, and absent when off", () => {
    expect(buildPath(manifest, { ...stateOf(manifest, "/mcp/core"), public: true }).path).toBe("/mcp/core/fl_public");
    expect(stateOf(manifest, "/mcp/core").public).toBeUndefined();
    expect(stateOf(manifest, "/mcp/core/fl_output_schemas/fl_public").public).toBe(true);
  });

  test("the default needs no selection", () => {
    const built = buildPath(manifest, stateOf(manifest, "/mcp"));
    expect(built.path).toBe("/mcp");
    expect(built.isDefault).toBe(true);
  });

  test("no tools is empty, not a path", () => {
    const built = buildPath(manifest, { ...stateOf(manifest, "/mcp"), listed: new Set(), demand: new Set() });
    expect(built.empty).toBe(true);
    expect(built.verified).toBe(false);
  });

  test("round trips seeded random states, tool by tool", () => {
    let seed = 20261216;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 300; i++) {
      const listed = new Set<string>(), demand = new Set<string>();
      for (const n of names) {
        const r = rnd();
        if (r < 0.4) listed.add(n);
        else if (r < 0.7) demand.add(n);
      }
      const readonly = rnd() < 0.15;
      const state: BuilderState = {
        listed, demand, readonly,
        noDestructive: !readonly && rnd() < 0.15,
        level: ([1, 2, 3] as const)[Math.floor(rnd() * 3)]!,
        format: (["json", "json", "csv", "auto"] as const)[Math.floor(rnd() * 4)]!,
        inline: demand.size > 0 && rnd() < 0.3,
        outs: rnd() < 0.3,
        quality: "max",
        qualities: {},
      };
      const built = buildPath(manifest, state);
      if (built.empty) continue;
      expect(built.verified).toBe(true);
      expectServes(state, built.path);
      // Reading the path back and building again gives the same path.
      expect(buildPath(manifest, stateOf(manifest, built.path)).path).toBe(built.path);
    }
  }, 30000);
});

describe("stateOf", () => {
  for (const c of fixture.fixed) {
    test(`reads ${c.input} as the prototype did`, () => {
      const s = stateOf(manifest, c.input), want = unpack(c.state);
      expect(sorted(s.listed)).toEqual(sorted(want.listed));
      expect(sorted(s.demand)).toEqual(sorted(want.demand));
      expect({ ...s, preset: undefined, listed: 0, demand: 0 }).toEqual({ ...want, preset: undefined, listed: 0, demand: 0 });
    });
  }

  test("a filter or a preset in any name style is recognized", () => {
    expect(stateOf(manifest, "/mcp/core/read-only").readonly).toBe(true);
    expect(stateOf(manifest, "/mcp/core/-Destructive").noDestructive).toBe(true);
    expect(stateOf(manifest, "/mcp/assetManagement").preset).toBe("asset-management");
  });

  test("throws on a path the parser rejects", () => {
    expect(() => stateOf(manifest, "/mcp/no-such-thing")).toThrow();
  });
});

describe("preset names", () => {
  test("a path that is one preset keeps that preset's name", () => {
    for (const p of ["/mcp/chatgpt", "/mcp/core", "/mcp/chatgpt/f_csv", "/mcp/chatgpt/readonly"]) {
      expect(buildPath(manifest, stateOf(manifest, p)).path).toBe(p);
    }
    expect(buildPath(manifest, stateOf(manifest, "/mcp/t_chatgpt")).path).toBe("/mcp/chatgpt");
  });

  test("the name is dropped once the tools differ from the preset", () => {
    const state = stateOf(manifest, "/mcp/chatgpt");
    state.listed.delete("delete-asset");
    expect(buildPath(manifest, state).path).not.toContain("chatgpt");
  });
});
