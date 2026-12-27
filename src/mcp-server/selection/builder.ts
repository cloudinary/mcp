/*
 * Writes the shortest selection path for a builder state, and reads a path back into a state.
 */

import { resolve, type SelectionManifest } from "./browser.js";
import { nameKey } from "./names.js";
import {
  DEFAULT_INLINE_SCHEMAS,
  type DynamicLevel,
  type Format,
  hasDescription,
  type InlineSchemas,
  type Level,
  levelOf,
  type Quality,
  qualityValue,
  readToken,
  type ResolvedSelection,
  type SharedQuality,
  sharedQuality,
  type ToolQuality,
} from "./selection.js";

export type BuilderState = SharedQuality & {
  // Tools served as named tools, before the filters below.
  listed: Set<string>;
  // Tools served through the dynamic tools, before the filters below.
  demand: Set<string>;
  readonly: boolean;
  noDestructive: boolean;
  level: DynamicLevel;
  format: Format;
  // Search results carry input schemas: true for the default number of them.
  inline: boolean | InlineSchemas;
  outs: boolean;
  // The tool list is served without sign-in.
  public?: boolean;
  // The preset the state was loaded from; its name is kept while it still serves the state.
  preset?: string;
};

export type ComponentKind = "listed" | "demand" | "filter" | "option";

export type Component = {
  text: string;
  kind: ComponentKind;
  // The wanted tools this component brings in.
  tools?: string[];
  // One sentence on what the component does.
  say: string;
};

export type BuiltPath = {
  // "/mcp" followed by the components.
  path: string;
  comps: Component[];
  // Tools served as named tools, after the filters.
  wantL: Set<string>;
  // Tools served through the dynamic tools, after the filters.
  wantD: Set<string>;
  // The path resolves to exactly the state.
  verified: boolean;
  // No tools are wanted; a path cannot serve an empty set.
  empty?: boolean;
  // The path is the default: "/mcp" with no selection.
  isDefault?: boolean;
};

type PresetSet = { named: Set<string>; dynamic: Set<string> };

type Context = {
  manifest: SelectionManifest;
  allNames: string[];
  tierOf: Map<string, string>;
  moduleOf: Map<string, string>;
  presetNames: string[];
  presetSets: Record<string, PresetSet>;
  // Paths already read.
  seen: Map<string, ResolvedSelection>;
};

// Between selections with the same number of names, one of these is a better start than a preset for one client or area.
const GENERAL_PRESETS = ["default", "essentials", "core", "all"];

const contexts = new WeakMap<SelectionManifest, Context>();

// What the builder needs from a manifest, once per manifest.
function contextOf(manifest: SelectionManifest): Context {
  let context = contexts.get(manifest);
  if (!context) {
    const presetNames = [...Object.keys(manifest.presets), "all"];
    context = {
      manifest,
      allNames: manifest.tools.map((t) => t.name),
      tierOf: new Map(manifest.tools.map((t) => [t.name, t.tier])),
      moduleOf: new Map(manifest.tools.map((t) => [t.name, t.module])),
      presetNames,
      presetSets: Object.fromEntries(presetNames.map((p) => {
        const r = resolve(manifest, "/mcp/t_" + p);
        return [p, { named: new Set(r.named), dynamic: new Set(r.dynamic) }];
      })),
      seen: new Map(),
    };
    contexts.set(manifest, context);
  }
  return context;
}

// Resolves a path, once while it is remembered; throws on an invalid path.
function read(manifest: SelectionManifest, path: string): ResolvedSelection {
  const { seen } = contextOf(manifest);
  let result = seen.get(path);
  if (!result) {
    result = resolve(manifest, path);
    if (seen.size >= 500) seen.clear();
    seen.set(path, result);
  }
  return result;
}

const sameSet = (a: Set<string>, b: Set<string>) =>
  a.size === b.size && [...a].every((x) => b.has(x));

export const pathOf = (comps: Component[]) =>
  "/mcp" + comps.map((c) => "/" + c.text).join("");

// True when a filter of the state removes the tool.
export function isBlocked(manifest: SelectionManifest, state: BuilderState, name: string): boolean {
  const tier = contextOf(manifest).tierOf.get(name);
  return (state.readonly && tier !== "read") || (state.noDestructive && tier === "destructive");
}

const LEVEL_TEXT: Record<Level, string> = {
  max: "complete",
  best: "every parameter, with the first sentence of its text",
  good: "every parameter, with a sentence only where the model writes free text",
  eco: "mandatory and common parameters",
  low: "name and summary",
};
const qualityText = (q: Quality): string =>
  !hasDescription(q) ? LEVEL_TEXT[levelOf(q)]
    : levelOf(q) === "low" ? "name and complete description"
    : `complete description, and ${LEVEL_TEXT[levelOf(q)]}`;

// Trailing components that apply to the whole selection.
function globals(state: BuilderState): Component[] {
  const g: Component[] = [];
  if (state.readonly) g.push({ text: "readonly", kind: "filter", say: "Removes every tool that changes data." });
  if (state.noDestructive && !state.readonly) g.push({ text: "-destructive", kind: "filter", say: "Removes tools that delete or overwrite, including upload, rename and update." });
  // The flags of the whole selection share one component.
  const flags = [
    state.inline ? [`inline_schemas${state.inline === true || state.inline === DEFAULT_INLINE_SCHEMAS ? "" : ":" + state.inline}`, `Search results carry the input schema of ${state.inline === "all" ? "every match" : "the best matches"}.`] : null,
    state.outs ? ["output_schemas", "Listed tools declare an output schema."] : null,
    state.public ? ["public", "The tool list is served without sign-in; calling a tool still needs it."] : null,
  ].filter((f): f is string[] => f !== null);
  if (flags.length > 0) g.push({ text: "fl_" + flags.map((f) => f[0]).join("."), kind: "option", say: flags.map((f) => f[1]).join(" ") });
  if (state.format !== "json") g.push({ text: "f_" + state.format, kind: "option", say: state.format === "csv" ? "List results are returned as CSV." : "List results are returned as CSV when that is smaller." });
  if (state.quality && state.quality !== "max") g.push({ text: "q_" + qualityValue(state.quality), kind: "option", say: `Tool definitions: ${qualityText(state.quality)}.` });
  return g;
}

// Covers a set of tools with modules, sub-modules and single tools.
// have: tools that may be named again without changing the result.
function cover(cx: Context, want: Set<string>, have: Set<string>, suffix: string, kind: ComponentKind, how: string): Component[] {
  const out: Component[] = [];
  const left = new Set(want);
  const moduleWord = (m: string) => cx.presetNames.includes(m) ? "m_" + m : m;
  for (const [m, subs] of Object.entries(cx.manifest.modules)) {
    const all = Object.values(subs).flat();
    const mine = all.filter((n) => left.has(n));
    if (mine.length === 0) continue;
    const missing = all.filter((n) => !have.has(n));
    // Sub-modules and single tools that hold the same tools.
    const parts = Object.values(subs).map((names) => {
      const count = names.filter((n) => left.has(n)).length;
      return count > 1 && names.every((n) => have.has(n)) ? 1 : count;
    }).reduce((a, b) => a + b, 0);
    if (missing.length === 0) {
      out.push({ text: moduleWord(m) + suffix, kind, tools: mine, say: `The ${m} module, ${how}.` });
    } else if (missing.length <= 2 && mine.length > missing.length + 2 && parts > missing.length) {
      out.push({ text: moduleWord(m) + missing.map((n) => ",-op_" + n).join("") + suffix, kind, tools: mine, say: `The ${m} module without ${missing.join(" and ")}, ${how}.` });
    } else {
      for (const [s, names] of Object.entries(subs)) {
        const smine = names.filter((n) => left.has(n));
        if (smine.length === 0) continue;
        if (names.every((n) => have.has(n)) && names.length > 1) {
          out.push({ text: `${m}:${s}` + suffix, kind, tools: smine, say: `${m}: ${s}, ${how}.` });
        } else {
          for (const n of smine) out.push({ text: "op_" + n + suffix, kind, tools: [n], say: `The tool ${n}, ${how}.` });
        }
      }
    }
    mine.forEach((n) => left.delete(n));
  }
  return out;
}

// The levels of some tools as text that can be compared.
const levelsText = (tools: string[], qualityOf: (name: string) => ToolQuality | undefined) =>
  JSON.stringify(tools.map((name) => {
    const { level, parameters = {} } = qualityOf(name) ?? { level: "max" };
    return [level, Object.entries(parameters).sort()];
  }));

// A parameter in full is no setting on a tool in full, as in the parser.
const wantedQuality = (state: BuilderState, name: string): ToolQuality => {
  const { level, parameters = {} } = state.qualities?.[name] ?? { level: state.quality ?? "max" };
  const own = Object.entries(parameters).filter(([, q]) => q !== "max" || level !== "max");
  return { level, ...(own.length > 0 ? { parameters: Object.fromEntries(own) } : {}) };
};

// Adds the levels of the state to components that serve the wanted tools.
// Without shared, the given components stay at the level of the whole selection.
function withLevels(manifest: SelectionManifest, comps: Component[], globalCount: number, wantL: Set<string>, wantD: Set<string>, state: BuilderState, dyn: string, shared: boolean): Component[] {
  if (!state.qualities) return comps;
  const wanted = (name: string) => wantedQuality(state, name).level;
  const whole = state.quality ?? "max";
  const out = comps.slice(0, comps.length - globalCount).map((c) => {
    if (c.kind === "filter" || !shared) return c;
    const r = read(manifest, "/mcp/" + c.text);
    const mine = [...r.named.filter((n) => wantL.has(n)), ...r.dynamic.filter((n) => wantD.has(n))];
    const level = sharedQuality(mine, Object.fromEntries(mine.map((n) => [n, { level: wanted(n) }]))).quality ?? "max";
    return mine.length === 0 || level === whole ? c
      : { ...c, text: `${c.text},q_${qualityValue(level)}`, say: `${c.say} Definitions: ${qualityText(level)}.` };
  });
  const rest = comps.slice(comps.length - globalCount);
  let served: Record<string, ToolQuality> | undefined;
  const refresh = () => {
    try { served = read(manifest, pathOf([...out, ...rest])).quality; return true; } catch { return false; }
  };
  const differs = (name: string) => (served?.[name]?.level ?? "max") !== wanted(name);
  if (!refresh()) return comps;
  // Modules, then sub-modules, named again with the level most of their tools have.
  const listable = (n: string) => wantL.has(n) || isBlocked(manifest, state, n);
  const { presetNames } = contextOf(manifest);
  const modules = Object.entries(manifest.modules);
  const units = [
    modules.map(([m, subs]) => ({ text: presetNames.includes(m) ? "m_" + m : m, tools: Object.values(subs).flat() })),
    modules.flatMap(([m, subs]) => Object.entries(subs).map(([sub, tools]) => ({ text: `${m}:${sub}`, tools }))),
  ];
  for (const parts of units) {
    for (const [names, suffix, kind, allowed] of [
      [wantL, "", "listed", listable],
      [wantD, "," + dyn, "demand", (n: string) => listable(n) || wantD.has(n)],
    ] as const) {
      for (const { text, tools } of parts) {
        const mine = tools.filter((n) => names.has(n));
        if (!mine.some(differs) || !tools.every(allowed)) continue;
        const level = sharedQuality(mine, Object.fromEntries(mine.map((n) => [n, { level: wanted(n) }]))).quality ?? "max";
        // Worth it when it takes fewer components than naming the tools.
        if (1 + mine.filter((n) => wanted(n) !== level).length >= mine.filter(differs).length) continue;
        out.push({ text: `${text}${suffix}${level === whole ? "" : `,q_${qualityValue(level)}`}`, kind, tools: mine, say: `The definitions of ${text}: ${qualityText(level)}.` });
      }
    }
    if (!refresh()) return comps;
  }
  // Tools and parameters that differ from the component that serves them.
  for (const [names, suffix, kind] of [[wantL, "", "listed"], [wantD, "," + dyn, "demand"]] as const) {
    for (const n of names) {
      const { level, parameters = {} } = wantedQuality(state, n);
      if (differs(n)) out.push({ text: `op_${n}${suffix}${level === whole ? "" : `,q_${qualityValue(level)}`}`, kind, tools: [n], say: `The tool ${n}: ${qualityText(level)}.` });
      for (const [p, q] of Object.entries(parameters)) out.push({ text: `op_${n}.${p},q_${qualityValue(q)}`, kind: "option", say: `The parameter ${p} of ${n} is shown at ${qualityValue(q)}.` });
    }
  }
  return [...out, ...rest];
}

// True when a path serves exactly the wanted tools.
function servesTools(manifest: SelectionManifest, path: string, wantL: Set<string>, wantD: Set<string>): boolean {
  let r;
  try { r = read(manifest, path); } catch { return false; }
  return sameSet(new Set(r.named), wantL) && sameSet(new Set(r.dynamic), wantD);
}

// True when a path serves exactly the wanted tools, level, format and definitions.
function serves(manifest: SelectionManifest, path: string, wantL: Set<string>, wantD: Set<string>, state: BuilderState): boolean {
  if (!servesTools(manifest, path, wantL, wantD)) return false;
  const r = read(manifest, path);
  return (wantD.size === 0 || r.level === state.level) && r.format === state.format
    && ((!r.quality && !state.quality && !state.qualities)
      || levelsText(r.tools, (n) => r.quality?.[n]) === levelsText(r.tools, (n) => wantedQuality(state, n)));
}

// Writes the shortest selection found for the state and checks it against the parser.
export function buildPath(manifest: SelectionManifest, state: BuilderState): BuiltPath {
  // Every definition in full: there are no levels to place.
  if (state.qualities && Object.keys(state.qualities).length === 0 && (state.quality ?? "max") === "max") {
    const { qualities: _none, ...rest } = state;
    return buildPath(manifest, rest);
  }
  const cx = contextOf(manifest);
  const { allNames, presetNames, presetSets } = cx;
  const rawL = new Set(allNames.filter((n) => state.listed.has(n)));
  const rawD = new Set(allNames.filter((n) => state.demand.has(n) && !state.listed.has(n)));
  const wantL = new Set([...rawL].filter((n) => !isBlocked(manifest, state, n)));
  const wantD = new Set([...rawD].filter((n) => !isBlocked(manifest, state, n)));
  const g = globals(state);
  const done = (comps: Component[], verified: boolean, isDefault?: boolean): BuiltPath =>
    ({ path: pathOf(comps), comps, wantL, wantD, verified, ...(isDefault ? { isDefault } : {}) });
  if (wantL.size + wantD.size === 0) return { ...done([], false), empty: true };

  const dyn = "fl_dynamic" + (state.level === 2 ? "" : ":" + state.level);
  const leveled = (comps: Component[], shared = true) => withLevels(manifest, comps, g.length, wantL, wantD, state, dyn, shared);
  const candidates: Component[][] = [];

  // One preset, or nothing at all.
  const preferred = state.preset && presetNames.includes(state.preset) ? [state.preset] : [];
  for (const p of ["", ...preferred, ...presetNames]) {
    const set = p ? presetSets[p]! : undefined;
    const comps: Component[] = [...(set ? [{ text: p, kind: (set.dynamic.size ? "demand" : "listed") as ComponentKind, tools: [...set.named, ...set.dynamic], say: `The ${p} preset.` }] : []), ...g];
    if (!servesTools(manifest, pathOf(comps), wantL, wantD)) continue;
    const path = leveled(comps);
    if (!serves(manifest, pathOf(path), wantL, wantD, state)) continue;
    // With modules or tools at levels of their own, another selection may be shorter.
    if (!path.slice(comps.length - g.length).some((c) => !/^(op_[^.,]*\.|q_|f_|fl_|readonly$|-)/.test(c.text))) return done(path, true, path.length === 0);
    candidates.push(path, leveled(comps, false));
  }

  // Whole modules, sub-modules or tools that hold the given tools and nothing outside "allowed".
  const units = (tools: Set<string>, allowed: Set<string>): { text: string; say: string }[] => {
    const out: { text: string; say: string }[] = [];
    for (const [m, subs] of Object.entries(manifest.modules)) {
      const all = Object.values(subs).flat();
      if (!all.some((n) => tools.has(n))) continue;
      if (all.every((n) => allowed.has(n))) { out.push({ text: presetNames.includes(m) ? "m_" + m : m, say: `the ${m} module` }); continue; }
      for (const [sub, names] of Object.entries(subs)) {
        if (!names.some((n) => tools.has(n))) continue;
        if (names.length > 1 && names.every((n) => allowed.has(n))) out.push({ text: `${m}:${sub}`, say: `${m}: ${sub}` });
        else names.filter((n) => tools.has(n)).forEach((n) => out.push({ text: "op_" + n, say: n }));
      }
    }
    return out;
  };

  // Tools a filter removes may be named or left out freely, so the path depends only on what is served.
  const free = new Set(allNames.filter((n) => isBlocked(manifest, state, n)));
  const okL = new Set([...wantL, ...free]);
  const both = new Set([...wantL, ...wantD, ...free]);
  const off = new Set(allNames.filter((n) => !wantL.has(n) && !wantD.has(n)));
  const notListed = new Set(allNames.filter((n) => !wantL.has(n)));
  const base = (p: string, demand: boolean): Component =>
    ({ text: p + (demand ? "," + dyn : ""), kind: demand || presetSets[p]!.dynamic.size ? "demand" : "listed", say: `The ${p} preset${demand ? ", on demand" : ""}.` });
  // A base to start from: nothing, a preset, core or all on demand, or a listed preset with all on demand.
  const listedOnly = presetNames.filter((p) => presetSets[p]!.dynamic.size === 0);
  const bases: Component[][] = [
    [],
    ...presetNames.map((p) => [base(p, false)]),
    ...listedOnly.filter((p) => p === "core" || p === "all").map((p) => [base(p, true)]),
    ...listedOnly.filter((p) => p !== "all" && presetNames.includes("all")).map((p) => [base(p, false), base("all", true)]),
  ];
  const started: Component[][] = [];
  for (const start of bases) {
    const comps = start.map((c) => ({ ...c }));
    let served = { named: new Set<string>(), dynamic: new Set<string>() };
    const refresh = () => {
      if (comps.length === 0) return true;
      try { const r = read(manifest, pathOf(comps)); served = { named: new Set(r.named), dynamic: new Set(r.dynamic) }; return true; } catch { return false; }
    };
    if (!refresh()) continue;
    // Cut inside the base what it lists but should not.
    const unwanted = new Set([...served.named].filter((n) => !okL.has(n)));
    if (unwanted.size && comps[0]) {
      const cuts = units(unwanted, notListed);
      const [name = "", ...flags] = comps[0].text.split(",");
      comps[0].text = [name, ...cuts.map((c) => "-" + c.text), ...flags].join(",");
      comps[0].say = comps[0].say.replace(/\.$/, "") + ` without ${cuts.map((c) => c.say).join(", ")}.`;
      if (!refresh()) continue;
    }
    // Add what is missing: listed first, then on demand.
    const needL = new Set([...wantL].filter((n) => !served.named.has(n)));
    comps.push(...cover(cx, needL, okL, "", "listed", "listed"));
    const needD = new Set([...wantD].filter((n) => !served.dynamic.has(n)));
    comps.push(...cover(cx, needD, both, "", "demand", "on demand").map((c) => ({ ...c, text: c.text + "," + dyn })));
    if (!refresh()) continue;
    // Cut what is served but should be off.
    const extra = new Set([...served.named, ...served.dynamic].filter((n) => off.has(n) && !free.has(n)));
    comps.push(...units(extra, off).map((c) => ({ text: "-" + c.text, kind: "filter" as ComponentKind, say: `Removes ${c.say}.` })));
    started.push([...comps, ...g]);
  }
  // Drops components that change nothing.
  const prune = (comps: Component[]): Component[] => {
    let kept = comps;
    for (let i = 0; i < kept.length - g.length;) {
      const without = kept.filter((_, j) => j !== i);
      // A single tool or a cut is only ever written when it is needed.
      if (/^(op_|-)/.test(kept[i]!.text)) { i++; continue; }
      if (without.length > g.length && serves(manifest, pathOf(without), wantL, wantD, state)) kept = without;
      else i++;
    }
    return kept;
  };
  const isSpecific = (item: string) => presetNames.includes(item) && !GENERAL_PRESETS.includes(item);
  // Fewest names wins, then no preset for one client or area, then the shorter text.
  const ranked = (list: Component[][]) => list
    .map((c) => ({ c, text: pathOf(c), names: pathOf(c).slice(5).split(/[/,]/).filter((w) => w && !/^(fl|f|q)_/.test(w)) }))
    .map((x) => ({ ...x, names: x.names.length, specific: x.names.filter(isSpecific).length }))
    .sort((x, y) => x.names - y.names || x.specific - y.specific || x.text.length - y.text.length)
    .map((x) => x.c);
  // Placing levels is slow, so only the shortest selections get them.
  for (const comps of ranked(started.filter((c) => servesTools(manifest, pathOf(c), wantL, wantD))).slice(0, 4)) {
    candidates.push(leveled(comps));
    if (state.qualities) candidates.push(leveled(comps, false));
  }
  const found = ranked(ranked(candidates.filter((c) => serves(manifest, pathOf(c), wantL, wantD, state))).slice(0, 3).map(prune))[0];
  if (found) return done(found, true);

  // Tool by tool: always exact.
  const comps = leveled([
    ...[...wantL].map((n) => ({ text: "op_" + n, kind: "listed" as ComponentKind, tools: [n], say: `The tool ${n}, listed.` })),
    ...[...wantD].map((n) => ({ text: "op_" + n + "," + dyn, kind: "demand" as ComponentKind, tools: [n], say: `The tool ${n}, on demand.` })),
    ...g,
  ]);
  return done(comps, serves(manifest, pathOf(comps), wantL, wantD, state));
}

// True when a component is only the exclude of a tier.
const excludesTier = (component: string, tier: string) => {
  const [key, value] = readToken(component);
  return key === "x" && nameKey(value) === tier;
};

// The level most modules have, and the tools that differ from it.
export function qualityByModule(manifest: SelectionManifest, tools: string[], quality?: Record<string, ToolQuality>): SharedQuality {
  const { moduleOf } = contextOf(manifest);
  return sharedQuality(tools, quality, (name) => moduleOf.get(name) ?? "");
}

// Reads a server path into a builder state through the server's own parser; throws on an invalid path.
// A filter in a component of its own becomes a switch; the tools are read without it.
export function stateOf(manifest: SelectionManifest, path: string): BuilderState {
  resolve(manifest, path);
  const [pathname = "", query = ""] = path.split("?");
  const parts = pathname.split("/");
  const isReadonly = (c: string) => excludesTier(c, "write"), isNoDestructive = (c: string) => excludesTier(c, "destructive");
  const readonly = parts.some(isReadonly), noDestructive = parts.some(isNoDestructive);
  const bare = parts.filter((c) => !isReadonly(c) && !isNoDestructive(c)).join("/") + (query ? "?" + query : "");
  const r = resolve(manifest, bare);
  // The one preset named by the path, when it is the whole selection.
  const selecting = bare.split("?")[0]!.split("/").slice(2).filter((c) => c && !/^((fl|f|q)_|op_[^,]*\.)/i.test(c));
  const word = selecting.length === 1 && !query ? selecting[0]!.replace(/^t_|,q_.*$/gi, "") : "";
  const preset = contextOf(manifest).presetNames.find((p) => nameKey(p) === nameKey(word));
  return {
    ...(preset ? { preset } : {}),
    listed: new Set(r.named),
    demand: new Set(r.dynamic),
    readonly,
    noDestructive: noDestructive && !readonly,
    level: r.level,
    format: r.format,
    inline: r.inlineSchemas === DEFAULT_INLINE_SCHEMAS || (r.inlineSchemas ?? false),
    outs: r.features.includes("output_schemas"),
    ...(r.public ? { public: true } : {}),
    ...qualityByModule(manifest, r.tools, r.quality),
  };
}
