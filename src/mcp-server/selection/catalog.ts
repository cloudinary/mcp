/*
 * Catalog of every tool joined with its grouping.
 */

import * as z from "zod";
import { createConsoleLogger } from "../console-logger.js";
import { createMCPServer } from "../server.js";
import type { ToolDefinition } from "../tools.js";
import { ALIASES, ALL_PRESET, MODULES, PRESETS } from "./groups.js";
import { isReservedName, normalize } from "./names.js";

export type Tier = "read" | "write" | "destructive";

export type AnyToolDefinition = ToolDefinition<z.ZodRawShape | undefined>;

export type CatalogEntry = {
  def: AnyToolDefinition;
  modules: string[];
  // Qualified as "module:sub-module".
  subModules: string[];
  presets: string[];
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
    presets: Record<string, string[]> = PRESETS,
    private readonly aliases: Record<string, string> = ALIASES,
  ) {
    for (const [name, def] of defs) {
      this.entries.set(name, {
        def,
        modules: [],
        subModules: [],
        presets: [ALL_PRESET],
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

    for (const [preset, names] of Object.entries(presets)) {
      for (const name of names) {
        this.known(name, `preset ${preset}`).presets.push(preset);
      }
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
    this.presets = [...Object.keys(presets), ALL_PRESET];
    this.subModules = Object.entries(modules).flatMap(([module, subs]) =>
      Object.keys(subs).map((sub) => `${module}:${sub}`)
    );

    // Presets and modules share one index because a plain word names either.
    this.groupIndex = indexNames("Group", [...this.presets, ...this.modules]);
    const reserved = [...this.groupIndex.values()].filter(isReservedName);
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

  private readonly groupIndex: Map<string, string>;
  private readonly toolIndex: Map<string, string>;

  // Builds the catalog once from the generated tool definitions.
  static load(): ToolCatalog {
    if (!ToolCatalog.instance) {
      const { toolMap } = createMCPServer({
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
    const found = this.groupIndex.get(normalize(name));
    return found !== undefined && this.presets.includes(found)
      ? found
      : undefined;
  }

  findModule(name: string): string | undefined {
    const found = this.groupIndex.get(normalize(name));
    return found !== undefined && this.modules.includes(found)
      ? found
      : undefined;
  }

  // Accepts "module:sub-module" or a bare sub-module name, which may be in several modules.
  findSubModules(name: string): string[] {
    const wanted = normalize(name);
    return this.subModules.filter((subModule) => {
      const qualified = normalize(subModule);
      return qualified === wanted || qualified.split(":")[1] === wanted;
    });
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

  // Takes sub-modules qualified as "module:sub-module".
  bySubModules(subModules: string[]): string[] {
    return this.filter((e) => e.subModules.some((s) => subModules.includes(s)));
  }

  byPreset(preset: string): string[] {
    return this.filter((e) => e.presets.includes(preset));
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
