import { describe, expect, test } from "bun:test";
import {
  type BuilderState,
  buildPath,
  resolve,
  type SelectionManifest,
  stateOf,
} from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import fixture from "./builder-fixture.json";

// Through JSON, as a page receives it.
const manifest: SelectionManifest = JSON.parse(
  JSON.stringify(buildManifest(ToolCatalog.load(), "0.0.0")),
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

  describe("matches the prototype on fixed selections", () => {
    for (const c of fixture.fixed) {
      test(c.input, () => {
        const built = buildPath(manifest, unpack(c.state));
        expect(built.path).toBe(c.path);
        expect(built.verified).toBe(true);
        expectServes(unpack(c.state), built.path);
      });
    }
  });

  test("matches the prototype on random module-shaped states", () => {
    for (const c of fixture.random) {
      const built = buildPath(manifest, unpack(c.state));
      expect(built.path).toBe(c.path);
      expect(built.verified).toBe(true);
    }
  });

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
    for (const [given, written] of [["", ""], [":5", ""], [":3", ":3"], [":all", ":all"]]) {
      const state = stateOf(manifest, `/mcp/all/fl_dynamic/fl_inline_schemas${given}`);
      const { path } = buildPath(manifest, state);
      expect(path).toEndWith(`inline_schemas${written}`);
      expect(stateOf(manifest, path).inline).toEqual(state.inline);
    }
  });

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
