/*
 * Builds the selection manifest: the tools with their grouping, and the names a selection may use.
 */

import { APP_INFO } from "../apps/extensions.js";
import type { SkillSummary } from "../skills.js";
import type { SelectionManifest } from "./browser.js";
import type { ToolCatalog } from "./catalog.js";
import { ALIASES, DEFAULT_PRESET, MODULES, PRESETS } from "./groups.js";
import { inputSchemaOf } from "./parameters.js";
import { summary } from "./quality.js";
import { DYNAMIC_LEVELS, FEATURE_FLAGS, FORMATS } from "./selection.js";

export function buildManifest(
  catalog: ToolCatalog,
  version: string,
  skills: SkillSummary[] = [],
): SelectionManifest {
  const tools = catalog.toolNames.map((name) => {
    const entry = catalog.get(name)!;
    const [module = "", subModule = ""] = (entry.subModules[0] ?? "").split(":");
    return {
      name,
      title: entry.def.annotations.title,
      summary: summary(entry.def.description),
      module,
      subModule,
      tier: entry.tier,
      parameters: catalog.parameterNames(name),
      schemaChars: JSON.stringify(inputSchemaOf(entry) ?? {}).length,
    };
  });

  return {
    version,
    tools,
    modules: MODULES,
    presets: PRESETS,
    aliases: ALIASES,
    flags: ["dynamic", ...FEATURE_FLAGS],
    formats: FORMATS,
    dynamicLevels: DYNAMIC_LEVELS,
    defaultPreset: DEFAULT_PRESET,
    apps: APP_INFO,
    skills,
  };
}
