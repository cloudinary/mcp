/*
 * Catalog of tools joined with their grouping. No server imports: also runs in a browser.
 */

import {
  ALIASES,
  ALL_PRESET,
  MODULES,
  PRESETS,
  PUBLIC_TOOLS,
} from "./groups.js";
import { isReservedName, nameKey } from "./names.js";

export type Tier = "read" | "write" | "destructive";

// What the catalog reads of a tool.
export type ToolInfo = {
  name: string;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean };
  // Names of its parameters, when the definition does not carry an input schema.
  parameters?: string[];
};

export type Entry<D extends ToolInfo = ToolInfo> = {
  def: D;
  modules: string[];
  // Qualified as "module:sub-module".
  subModules: string[];
  tier: Tier;
};

// Maps each name in its comparison form to the name itself.
function indexNames(kind: string, names: string[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const name of names) {
    const other = index.get(nameKey(name));
    if (other !== undefined) {
      throw new Error(`${kind} names "${name}" and "${other}" are read as the same name`);
    }
    index.set(nameKey(name), name);
  }
  return index;
}

// Classifies a tool by its annotations.
export function tierOf(def: ToolInfo): Tier {
  if (def.annotations.readOnlyHint) return "read";
  if (def.annotations.destructiveHint) return "destructive";
  return "write";
}

export class Catalog<D extends ToolInfo = ToolInfo> {
  private readonly entries = new Map<string, Entry<D>>();

  constructor(
    defs: Map<string, D>,
    modules: Record<string, Record<string, string[]>> = MODULES,
    private readonly presetDefs: Record<string, string[] | string> = PRESETS,
    private readonly aliases: Record<string, string> = ALIASES,
    private readonly publicTools: string[] = PUBLIC_TOOLS,
  ) {
    for (const [name, def] of defs) {
      this.entries.set(name, {
        def,
        modules: [],
        subModules: [],
        tier: tierOf(def),
      });
    }

    for (const [module, subModules] of Object.entries(modules)) {
      for (const [subModule, names] of Object.entries(subModules)) {
        for (const name of names) {
          const entry = this.known(name, `${module}:${subModule}`);
          if (!entry.modules.includes(module)) entry.modules.push(module);
          entry.subModules.push(`${module}:${subModule}`);
        }
      }
    }

    for (const [preset, names] of Object.entries(presetDefs)) {
      if (typeof names === "string") continue;
      for (const name of names) this.known(name, `preset ${preset}`);
    }

    const ungrouped = [...this.entries.values()]
      .filter((e) => e.subModules.length === 0)
      .map((e) => e.def.name);
    if (ungrouped.length > 0) {
      throw new Error(`Tools with no sub-module: ${ungrouped.join(", ")}`);
    }

    for (const [alias, name] of Object.entries(aliases)) {
      this.known(name, `alias ${alias}`);
      if (this.entries.has(alias)) {
        throw new Error(`Alias "${alias}" is also a tool name`);
      }
    }

    this.modules = Object.keys(modules);
    this.presets = [...Object.keys(presetDefs), ALL_PRESET];
    this.subModules = Object.entries(modules).flatMap(([module, subs]) =>
      Object.keys(subs).map((sub) => `${module}:${sub}`)
    );

    // A preset and a module may have the same name.
    this.presetIndex = indexNames("Preset", this.presets);
    this.moduleIndex = indexNames("Module", this.modules);
    this.subModuleIndex = indexNames("Sub-module", this.subModules);
    const reserved = [...this.presets, ...this.modules].filter(isReservedName);
    if (reserved.length > 0) {
      throw new Error(`Reserved group names: ${reserved.join(", ")}`);
    }

    this.toolIndex = indexNames("Tool", [
      ...this.entries.keys(),
      ...Object.keys(aliases),
    ]);

    for (const name of publicTools) this.known(name, "public tools");
  }

  readonly modules: string[];
  readonly presets: string[];
  // Qualified as "module:sub-module".
  readonly subModules: string[];

  private readonly presetIndex: Map<string, string>;
  private readonly moduleIndex: Map<string, string>;
  private readonly subModuleIndex: Map<string, string>;
  private readonly toolIndex: Map<string, string>;

  // Whether the tool runs without credentials.
  isPublic(name: string): boolean {
    return this.publicTools.includes(name);
  }

  // Returns the current name of a tool given its name or an old alias.
  findTool(name: string): string | undefined {
    const found = this.toolIndex.get(nameKey(name));
    return found === undefined ? undefined : this.aliases[found] ?? found;
  }

  findPreset(name: string): string | undefined {
    return this.presetIndex.get(nameKey(name));
  }

  findModule(name: string): string | undefined {
    return this.moduleIndex.get(nameKey(name));
  }

  // Takes a sub-module qualified as "module:sub-module".
  findSubModule(name: string): string | undefined {
    return this.subModuleIndex.get(nameKey(name));
  }

  // Returns a preset's tool names, or its selection in the path syntax.
  presetDefinition(preset: string): string[] | string {
    return preset === ALL_PRESET
      ? this.toolNames
      : this.presetDefs[preset] ?? [];
  }

  get(name: string): Entry<D> | undefined {
    return this.entries.get(name);
  }

  parameterNames(tool: string): string[] {
    return this.get(tool)?.def.parameters ?? [];
  }

  get toolNames(): string[] {
    return [...this.entries.keys()];
  }

  byModule(module: string): string[] {
    return this.filter((e) => e.modules.includes(module));
  }

  // Takes a sub-module qualified as "module:sub-module".
  bySubModule(subModule: string): string[] {
    return this.filter((e) => e.subModules.includes(subModule));
  }

  private filter(predicate: (entry: Entry<D>) => boolean): string[] {
    return [...this.entries.values()].filter(predicate).map((e) => e.def.name);
  }

  private known(name: string, where: string): Entry<D> {
    const entry = this.entries.get(name);
    if (!entry) {
      throw new Error(`Unknown tool "${name}" in ${where}`);
    }
    return entry;
  }
}
