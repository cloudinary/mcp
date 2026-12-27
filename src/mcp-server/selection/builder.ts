/*
 * Writes the shortest selection path for a builder state, and reads a path back into a state.
 */

import { parse, resolve, type SelectionManifest } from "./browser.js";
import { nameKey } from "./names.js";
import {
  DEFAULT_INLINE_SCHEMAS,
  type DynamicLevel,
  type Format,
  type InlineSchemas,
  mostCommon,
  type Quality,
  qualityFor,
  qualityText,
  qualityValue,
  readToken,
  relativeQuality,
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

// A component before it is written.
type Part = {
  kind: ComponentKind;
  // What it names; a setting names no tools, and a cut removes them.
  unit: "preset" | "module" | "subModule" | "tool" | "cut" | "setting";
  // The item as written, such as "m_video", or the text of a setting.
  item: string;
  // Items it leaves out.
  excludes?: string[];
  // Served through the dynamic tools.
  dynamic?: boolean;
  level?: Quality;
  tools?: string[];
  // What it does, without the last period.
  say: string;
};

// A module, a sub-module or a tool that stands for some tools.
type Unit = { unit: "module" | "subModule" | "tool"; item: string; name: string; tools: string[] };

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

// Resolves a path, once while it is remembered; undefined when it is invalid.
function read(manifest: SelectionManifest, path: string): ResolvedSelection | undefined {
  const { seen } = contextOf(manifest);
  let result = seen.get(path);
  if (!result) {
    try { result = resolve(manifest, path); } catch { return undefined; }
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

// The components that apply to the whole selection; they come last.
function settingsOf(state: BuilderState): Part[] {
  const settings: Part[] = [];
  const add = (item: string, say: string, kind: ComponentKind = "option") => settings.push({ unit: "setting", kind, item, say });
  if (state.readonly) add("readonly", "Removes every tool that changes data", "filter");
  if (state.noDestructive && !state.readonly) add("-destructive", "Removes tools that delete or overwrite, including upload, rename and update", "filter");
  // The flags of the whole selection share one component.
  const flags: [string, string][] = [];
  if (state.inline) {
    const count = state.inline === true || state.inline === DEFAULT_INLINE_SCHEMAS ? "" : `:${state.inline}`;
    flags.push([`inline_schemas${count}`, `Search results carry the input schema of ${state.inline === "all" ? "every match" : "the best matches"}`]);
  }
  if (state.outs) flags.push(["output_schemas", "Listed tools declare an output schema"]);
  if (state.public) flags.push(["public", "The tool list is served without sign-in; calling a tool still needs it"]);
  if (flags.length > 0) add("fl_" + flags.map(([flag]) => flag).join("."), flags.map(([, say]) => say).join(". "));
  if (state.format !== "json") add("f_" + state.format, state.format === "csv" ? "List results are returned as CSV" : "List results are returned as CSV when that is smaller");
  if (state.quality !== "max") add("q_" + qualityValue(state.quality), `Tool definitions: ${qualityText(state.quality)}`);
  return settings;
}

// A parameter in full is no setting on a tool in full, as in the parser.
function wantedQuality(state: BuilderState, name: string): ToolQuality {
  const { level, parameters = {} } = state.qualities[name] ?? { level: state.quality };
  const own = Object.entries(parameters).filter(([, q]) => q !== "max" || level !== "max");
  return { level, ...(own.length > 0 ? { parameters: Object.fromEntries(own) } : {}) };
}

function sameQuality(a: ToolQuality, b: ToolQuality): boolean {
  const text = ({ parameters = {} }: ToolQuality) => JSON.stringify(Object.entries(parameters).sort());
  return a.level === b.level && text(a) === text(b);
}

// Finds the shortest path for one state.
class PathBuilder {
  private readonly cx: Context;
  // The wanted tools, after the filters.
  private readonly listed: Set<string>;
  private readonly demand: Set<string>;
  // Tools a filter removes; they may be named or left out, so the path depends only on what is served.
  private readonly free: Set<string>;
  private readonly settings: Part[];
  // The level and parameters of each wanted tool.
  private readonly qualities: Map<string, ToolQuality>;
  // Some tool differs from the level of the whole selection.
  private readonly hasLevels: boolean;

  constructor(private readonly manifest: SelectionManifest, private readonly state: BuilderState) {
    this.cx = contextOf(manifest);
    const names = this.cx.allNames;
    this.free = new Set(names.filter((n) => isBlocked(manifest, state, n)));
    this.listed = new Set(names.filter((n) => state.listed.has(n) && !this.free.has(n)));
    this.demand = new Set(names.filter((n) => state.demand.has(n) && !state.listed.has(n) && !this.free.has(n)));
    this.settings = settingsOf(state);
    this.qualities = new Map([...this.listed, ...this.demand].map((n) => [n, wantedQuality(state, n)]));
    this.hasLevels = [...this.qualities.values()].some((q) => q.level !== state.quality || q.parameters);
  }

  build(): BuiltPath {
    if (this.listed.size + this.demand.size === 0) return { path: pathOf([]), comps: [], wantL: this.listed, wantD: this.demand, verified: false, empty: true };
    const leveled: Part[][] = [];
    for (const preset of this.exactPresets()) {
      const parts = this.withLevels(preset);
      if (!this.serves(parts)) continue;
      // With modules or tools at levels of their own, another selection may be shorter.
      if (parts.every((p) => p.unit === "preset" || p.unit === "setting")) return this.done(parts, true);
      leveled.push(parts, this.withLevels(preset, false));
    }
    // Placing levels is slow, so only the shortest selections get them.
    const selections = this.starts().map((start) => this.complete(start))
      .filter((parts) => parts !== undefined && this.servesTools(parts)) as Part[][];
    for (const parts of this.ranked(selections).slice(0, 4)) {
      leveled.push(this.withLevels(parts));
      if (this.hasLevels) leveled.push(this.withLevels(parts, false));
    }
    const best = this.ranked(leveled.filter((parts) => this.serves(parts))).slice(0, 3).map((parts) => this.prune(parts));
    const [found] = this.ranked(best);
    if (found) return this.done(found, true);

    // Tool by tool: always exact.
    const parts = this.withLevels([
      ...[...this.listed].map((n): Part => ({ unit: "tool", kind: "listed", item: "op_" + n, tools: [n], say: `The tool ${n}, listed` })),
      ...[...this.demand].map((n): Part => ({ unit: "tool", kind: "demand", item: "op_" + n, dynamic: true, tools: [n], say: `The tool ${n}, on demand` })),
    ]);
    return this.done(parts, this.serves(parts));
  }

  // Writes parts as components.
  private write(parts: Part[]): Component[] {
    const dynamic = "fl_dynamic" + (this.state.level === 2 ? "" : ":" + this.state.level);
    return [...parts, ...this.settings].map((p) => ({
      text: [
        (p.unit === "cut" ? "-" : "") + p.item,
        ...(p.excludes ?? []).map((item) => "-" + item),
        ...(p.dynamic ? [dynamic] : []),
        ...(p.level ? ["q_" + qualityValue(p.level)] : []),
      ].join(","),
      kind: p.kind,
      ...(p.tools ? { tools: p.tools } : {}),
      say: p.say + ".",
    }));
  }

  private done(parts: Part[], verified: boolean): BuiltPath {
    const comps = this.write(parts);
    return {
      path: pathOf(comps), comps, wantL: this.listed, wantD: this.demand, verified,
      ...(comps.length === 0 ? { isDefault: true } : {}),
    };
  }

  private read(parts: Part[]): ResolvedSelection | undefined {
    return read(this.manifest, pathOf(this.write(parts)));
  }

  // True when the parts serve exactly the wanted tools.
  private servesTools(parts: Part[]): boolean {
    const r = this.read(parts);
    return r !== undefined && sameSet(new Set(r.named), this.listed) && sameSet(new Set(r.dynamic), this.demand);
  }

  // True when the parts serve exactly the wanted tools, level, format and definitions.
  private serves(parts: Part[]): boolean {
    const r = this.read(parts);
    return r !== undefined && this.servesTools(parts)
      && (this.demand.size === 0 || r.level === this.state.level) && r.format === this.state.format
      && r.tools.every((n) => sameQuality(qualityFor(r.quality, n), this.qualities.get(n)!));
  }

  // The default and the presets that serve the wanted tools; the preset of the state comes first.
  private exactPresets(): Part[][] {
    const { presetNames, presetSets } = this.cx;
    const own = presetNames.filter((p) => p === this.state.preset);
    return [[], ...[...own, ...presetNames].map((p) => {
      const { named, dynamic } = presetSets[p]!;
      return [{ ...this.preset(p), tools: [...named, ...dynamic] }];
    })].filter((parts) => this.servesTools(parts));
  }

  private preset(name: string, dynamic = false): Part {
    const demand = dynamic || this.cx.presetSets[name]!.dynamic.size > 0;
    return {
      unit: "preset", kind: demand ? "demand" : "listed", item: name,
      ...(dynamic ? { dynamic } : {}),
      say: `The ${name} preset${dynamic ? ", on demand" : ""}`,
    };
  }

  // What a selection may start from: nothing, a preset, core or all on demand, or a listed preset with all on demand.
  private starts(): Part[][] {
    const { presetNames, presetSets } = this.cx;
    const listed = presetNames.filter((p) => presetSets[p]!.dynamic.size === 0);
    return [
      [],
      ...presetNames.map((p) => [this.preset(p)]),
      ...listed.filter((p) => p === "core" || p === "all").map((p) => [this.preset(p, true)]),
      ...listed.filter((p) => p !== "all").map((p) => [this.preset(p), this.preset("all", true)]),
    ];
  }

  // Cuts what a start has too much and adds what is missing; undefined when that gives no path.
  private complete(start: Part[]): Part[] | undefined {
    let parts = start;
    let served = this.servedBy(parts);
    if (!served) return undefined;
    // Cut inside the start what it lists but should not.
    const unwanted = new Set([...served.named].filter((n) => !this.listed.has(n) && !this.free.has(n)));
    const [first, ...others] = parts;
    if (unwanted.size > 0 && first) {
      const cuts = this.units(unwanted, (n) => !this.listed.has(n));
      parts = [{ ...first, excludes: cuts.map((c) => c.item), say: `${first.say} without ${cuts.map((c) => c.name).join(", ")}` }, ...others];
      served = this.servedBy(parts);
      if (!served) return undefined;
    }
    // Add what is missing: listed first, then on demand.
    const { named, dynamic } = served;
    parts = [
      ...parts,
      ...this.cover([...this.listed].filter((n) => !named.has(n)), (n) => this.listed.has(n) || this.free.has(n), false),
      ...this.cover([...this.demand].filter((n) => !dynamic.has(n)), (n) => this.qualities.has(n) || this.free.has(n), true),
    ];
    served = this.servedBy(parts);
    if (!served) return undefined;
    // Cut what is served but should be off.
    const off = (n: string) => !this.qualities.has(n);
    const extra = new Set([...served.named, ...served.dynamic].filter((n) => off(n) && !this.free.has(n)));
    return [...parts, ...this.units(extra, off).map((c): Part => ({ unit: "cut", kind: "filter", item: c.item, say: `Removes ${c.name}` }))];
  }

  // The tools parts serve without the settings; none for no parts.
  private servedBy(parts: Part[]): PresetSet | undefined {
    if (parts.length === 0) return { named: new Set(), dynamic: new Set() };
    const r = read(this.manifest, pathOf(this.write(parts).slice(0, parts.length)));
    return r && { named: new Set(r.named), dynamic: new Set(r.dynamic) };
  }

  // A module as written; "m_" tells it from a preset with the same name.
  private moduleUnit(module: string): Unit {
    const tools = Object.values(this.manifest.modules[module]!).flat();
    return { unit: "module", item: this.cx.presetNames.includes(module) ? "m_" + module : module, name: `the ${module} module`, tools };
  }

  private subModuleUnits(module: string): Unit[] {
    return Object.entries(this.manifest.modules[module]!)
      .map(([sub, tools]) => ({ unit: "subModule", item: `${module}:${sub}`, name: `${module}: ${sub}`, tools }));
  }

  // The fewest units of one module that hold the given tools and nothing that is not allowed.
  private unitsOf(module: string, tools: Set<string>, allowed: (name: string) => boolean): Unit[] {
    const whole = this.moduleUnit(module);
    if (!whole.tools.some((n) => tools.has(n))) return [];
    if (whole.tools.every(allowed)) return [whole];
    return this.subModuleUnits(module).flatMap((sub) => {
      const mine = sub.tools.filter((n) => tools.has(n));
      return mine.length > 0 && sub.tools.length > 1 && sub.tools.every(allowed) ? [sub]
        : mine.map((n): Unit => ({ unit: "tool", item: "op_" + n, name: n, tools: [n] }));
    });
  }

  private units(tools: Set<string>, allowed: (name: string) => boolean): Unit[] {
    return Object.keys(this.manifest.modules).flatMap((module) => this.unitsOf(module, tools, allowed));
  }

  // Covers tools with modules, sub-modules and single tools.
  // allowed: tools that may be named again without changing the result.
  private cover(names: string[], allowed: (name: string) => boolean, dynamic: boolean): Part[] {
    const tools = new Set(names);
    const how = dynamic ? "on demand" : "listed";
    const part = (unit: Unit, say: string, excludes?: string[]): Part => ({
      unit: unit.unit, kind: dynamic ? "demand" : "listed", item: unit.item,
      ...(excludes ? { excludes } : {}),
      ...(dynamic ? { dynamic } : {}),
      tools: unit.tools.filter((n) => tools.has(n)), say: `${say}, ${how}`,
    });
    return Object.keys(this.manifest.modules).flatMap((module) => {
      const units = this.unitsOf(module, tools, allowed);
      const whole = this.moduleUnit(module);
      const missing = whole.tools.filter((n) => !allowed(n));
      const mine = whole.tools.filter((n) => tools.has(n));
      // A module without one or two tools, when that takes no more names.
      if (missing.length > 0 && missing.length <= 2 && mine.length > missing.length + 2 && units.length > missing.length) {
        return [part(whole, `The ${module} module without ${missing.join(" and ")}`, missing.map((n) => "op_" + n))];
      }
      return units.map((u) => part(u, u.unit === "module" ? `The ${module} module` : u.unit === "tool" ? `The tool ${u.name}` : u.name));
    });
  }

  private levelOf(name: string): Quality {
    return this.qualities.get(name)!.level;
  }

  // The level most of the tools have, as written: none for the level of the whole selection.
  private sharedLevel(tools: string[]): { shared: Quality; level?: Quality } {
    const shared = mostCommon(tools.map((n) => this.levelOf(n)));
    return { shared, ...(shared !== this.state.quality ? { level: shared } : {}) };
  }

  // Adds the levels of the state to parts that serve the wanted tools.
  // Without shared, the given parts stay at the level of the whole selection.
  private withLevels(parts: Part[], shared = true): Part[] {
    if (!this.hasLevels) return parts;
    const out = shared ? parts.map((p) => this.atSharedLevel(p)) : [...parts];
    let served = this.read(out);
    const differs = (name: string) => qualityFor(served?.quality, name).level !== this.levelOf(name);
    if (!served) return parts;
    const listable = (n: string) => this.listed.has(n) || this.free.has(n);
    const sides = [
      { names: this.listed, kind: "listed", dynamic: false, allowed: listable },
      { names: this.demand, kind: "demand", dynamic: true, allowed: (n: string) => listable(n) || this.demand.has(n) },
    ] as const;
    // Modules, then sub-modules, named again with the level most of their tools have.
    const modules = Object.keys(this.manifest.modules);
    for (const units of [modules.map((m) => this.moduleUnit(m)), modules.flatMap((m) => this.subModuleUnits(m))]) {
      for (const { names, kind, dynamic, allowed } of sides) {
        for (const { unit, item, tools } of units) {
          const mine = tools.filter((n) => names.has(n));
          if (!mine.some(differs) || !tools.every(allowed)) continue;
          const { shared: most, level } = this.sharedLevel(mine);
          // Worth it when it takes fewer components than naming the tools.
          if (1 + mine.filter((n) => this.levelOf(n) !== most).length >= mine.filter(differs).length) continue;
          out.push({ unit, kind, item, dynamic, ...(level ? { level } : {}), tools: mine, say: `The definitions of ${item}: ${qualityText(most)}` });
        }
      }
      served = this.read(out);
      if (!served) return parts;
    }
    // Tools and parameters that differ from the component that serves them.
    for (const { names, kind, dynamic } of sides) {
      for (const n of names) {
        const { shared: own, level } = this.sharedLevel([n]);
        if (differs(n)) out.push({ unit: "tool", kind, item: "op_" + n, dynamic, ...(level ? { level } : {}), tools: [n], say: `The tool ${n}: ${qualityText(own)}` });
        for (const [parameter, q] of Object.entries(this.qualities.get(n)!.parameters ?? {})) {
          out.push({ unit: "setting", kind: "option", item: `op_${n}.${parameter}`, level: q, say: `The parameter ${parameter} of ${n} is shown at ${qualityValue(q)}` });
        }
      }
    }
    return out;
  }

  // Gives a part the level most of its tools have.
  private atSharedLevel(part: Part): Part {
    const served = part.unit === "cut" ? undefined : this.servedBy([part]);
    if (!served) return part;
    const mine = [...[...served.named].filter((n) => this.listed.has(n)), ...[...served.dynamic].filter((n) => this.demand.has(n))];
    const { level } = this.sharedLevel(mine);
    return mine.length === 0 || !level ? part : { ...part, level, say: `${part.say}. Definitions: ${qualityText(level)}` };
  }

  // Drops parts that change nothing. A single tool, a cut or a setting is only ever written when it is needed.
  private prune(parts: Part[]): Part[] {
    let kept = parts;
    for (let i = 0; i < kept.length;) {
      const without = kept.filter((_, j) => j !== i);
      const droppable = ["preset", "module", "subModule"].includes(kept[i]!.unit);
      if (droppable && without.length > 0 && this.serves(without)) kept = without;
      else i++;
    }
    return kept;
  }

  // Fewest names wins, then no preset for one client or area, then the shorter text.
  private ranked(selections: Part[][]): Part[][] {
    return selections
      .map((parts) => ({
        parts,
        names: parts.reduce((count, p) => count + 1 + (p.excludes?.length ?? 0), 0),
        specific: parts.filter((p) => p.unit === "preset" && !GENERAL_PRESETS.includes(p.item)).length,
        length: pathOf(this.write(parts)).length,
      }))
      .sort((x, y) => x.names - y.names || x.specific - y.specific || x.length - y.length)
      .map((x) => x.parts);
  }
}

// Writes the shortest selection found for the state and checks it against the parser.
export function buildPath(manifest: SelectionManifest, state: BuilderState): BuiltPath {
  return new PathBuilder(manifest, state).build();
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
  const [only, ...others] = parse(bare).url.filter((c) => c.action);
  const word = only && others.length === 0 && !query && only.excludes.length === 0 && !only.dynamic ? only.action!.value : "";
  const preset = contextOf(manifest).presetNames.find((p) => nameKey(p) === nameKey(word));
  // The level the path sets for the whole selection, when a tool has it.
  const whole = parse(bare).settings.qualities.at(-1);
  const levels = whole && r.tools.some((n) => qualityFor(r.quality, n).level === whole)
    ? relativeQuality(r.tools, r.quality, whole)
    : qualityByModule(manifest, r.tools, r.quality);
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
    ...levels,
  };
}
