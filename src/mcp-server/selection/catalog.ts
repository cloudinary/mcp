/*
 * Catalog of every tool joined with its grouping.
 */

import * as z from "zod";
import { createConsoleLogger } from "../console-logger.js";
import type { ToolDefinition } from "../tools.js";
import { createServer } from "./generated.js";
import { ALIASES, ALL_PRESET, MODULES, PRESETS } from "./groups.js";
import { isReservedName, normalize } from "./names.js";

export type Tier = "read" | "write" | "destructive";

export type AnyToolDefinition = ToolDefinition<z.ZodRawShape | undefined>;

export type CatalogEntry = {
  def: AnyToolDefinition;
  modules: string[];
  // Qualified as "module:sub-module".
  subModules: string[];
  tier: Tier;
};

// Maps each name in its comparison form to the name itself.
function indexNames(kind: string, names: string[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const name of names) {
    const other = index.get(normalize(name));
    if (other !== undefined) {
      throw new Error(`${kind} names "${name}" and "${other}" are read as the same name`);
    }
    index.set(normalize(name), name);
  }
  return index;
}

// Classifies a tool by its annotations.
export function tierOf(def: AnyToolDefinition): Tier {
  if (def.annotations.readOnlyHint) return "read";
  if (def.annotations.destructiveHint) return "destructive";
  return "write";
}

export class ToolCatalog {
  private static instance: ToolCatalog | undefined;

  private readonly entries = new Map<string, CatalogEntry>();

  constructor(
    defs: Map<string, AnyToolDefinition>,
    modules: Record<string, Record<string, string[]>> = MODULES,
    private readonly presetDefs: Record<string, string[] | string> = PRESETS,
    private readonly aliases: Record<string, string> = ALIASES,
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
    const reserved = [...this.presets, ...this.modules].filter(isReservedName);
    if (reserved.length > 0) {
      throw new Error(`Reserved group names: ${reserved.join(", ")}`);
    }

    this.toolIndex = indexNames("Tool", [
      ...this.entries.keys(),
      ...Object.keys(aliases),
    ]);
  }

  readonly modules: string[];
  readonly presets: string[];
  // Qualified as "module:sub-module".
  readonly subModules: string[];

  private readonly presetIndex: Map<string, string>;
  private readonly moduleIndex: Map<string, string>;
  private readonly toolIndex: Map<string, string>;

  // Builds the catalog once from the generated tool definitions.
  static load(): ToolCatalog {
    if (!ToolCatalog.instance) {
      const { toolMap } = createServer({
        logger: createConsoleLogger("error"),
        dynamic: true,
      });
      ToolCatalog.instance = new ToolCatalog(toolMap);
    }
    return ToolCatalog.instance;
  }

  // Returns the current name of a tool given its name or an old alias.
  findTool(name: string): string | undefined {
    const found = this.toolIndex.get(normalize(name));
    return found === undefined ? undefined : this.aliases[found] ?? found;
  }

  findPreset(name: string): string | undefined {
    return this.presetIndex.get(normalize(name));
  }

  findModule(name: string): string | undefined {
    return this.moduleIndex.get(normalize(name));
  }

  // Takes a sub-module qualified as "module:sub-module".
  findSubModule(name: string): string | undefined {
    const wanted = normalize(name);
    return this.subModules.find((subModule) => normalize(subModule) === wanted);
  }

  // Returns a preset's tool names, or its selection in the path syntax.
  presetDefinition(preset: string): string[] | string {
    return preset === ALL_PRESET
      ? this.toolNames
      : this.presetDefs[preset] ?? [];
  }

  get(name: string): CatalogEntry | undefined {
    return this.entries.get(name);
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

  private filter(predicate: (entry: CatalogEntry) => boolean): string[] {
    return [...this.entries.values()].filter(predicate).map((e) => e.def.name);
  }

  private known(name: string, where: string): CatalogEntry {
    const entry = this.entries.get(name);
    if (!entry) {
      throw new Error(`Unknown tool "${name}" in ${where}`);
    }
    return entry;
  }
}
