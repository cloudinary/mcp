/*
 * Parses a tool selection from a request and resolves it to tool names.
 */

import type { ToolCatalog } from "./catalog.js";
import { SelectionError } from "./errors.js";
import { ALL_PRESET, DEFAULT_PRESET } from "./groups.js";
import { KEY_PATTERN, KEYS, normalize, READONLY_WORD } from "./names.js";

export type Mode = "named" | "dynamic" | "code";

// How the dynamic tools are laid out: 1 one tool, 2 an executor per tier, 3 one executor.
export type DynamicLevel = 1 | 2 | 3;

export type Format = "json" | "csv" | "auto";

export type Action = {
  // A word is a preset or a module, decided when it is resolved.
  kind: "module" | "preset" | "tool" | "word";
  value: string;
};

export type Component = {
  action?: Action;
  excludes: string[];
  // Serve this component's tools through the dynamic tools.
  dynamic?: boolean;
};

// What a request asks for besides tools, each list in the order given.
export type Settings = {
  flags: string[];
  levels: DynamicLevel[];
  formats: Format[];
};

export type ResolvedSelection = {
  mode: Mode;
  // Layout of the dynamic tools; only used in dynamic mode.
  level: DynamicLevel;
  // Every selected tool, in catalog order.
  tools: string[];
  // Selected tools served as named tools.
  named: string[];
  // Selected tools served through the dynamic tools.
  dynamic: string[];
  // The tool list may be read without credentials.
  public: boolean;
  // Output format of the tools that return a list.
  format: Format;
  features: string[];
};

type Resolved = {
  selected: Set<string>;
  named: Set<string>;
};

type Parsed = {
  components: Component[];
  settings: Settings;
};

const MCP_PATH = "/mcp";
const HEADER_PREFIX = "cloudinary-";
const HEADER_NAMES: Record<string, string> = { mode: "mcp-mode" };

const DYNAMIC_FLAG = "dynamic";
const MODE_FLAGS = [DYNAMIC_FLAG, "code"];
export const PUBLIC_FLAG = "public";
export const INLINE_SCHEMAS_FLAG = "inline_schemas";
export const OUTPUT_SCHEMAS_FLAG = "output_schemas";
export const FEATURE_FLAGS = [
  INLINE_SCHEMAS_FLAG,
  OUTPUT_SCHEMAS_FLAG,
  "insiders",
];
const FLAGS = [...MODE_FLAGS, PUBLIC_FLAG, ...FEATURE_FLAGS];

export const DYNAMIC_LEVELS: DynamicLevel[] = [1, 2, 3];
export const DEFAULT_DYNAMIC_LEVEL: DynamicLevel = 2;
const FORMATS: Format[] = ["json", "csv", "auto"];
const DEFAULT_FORMAT: Format = "json";

const ACTION_KINDS: Record<string, Action["kind"]> = {
  m: "module",
  t: "preset",
  op: "tool",
};

export class Selection {
  constructor(
    readonly url: Component[],
    readonly header: Component[],
    readonly settings: Settings,
  ) {}

  // Reads the selection from the path, then the query as further components, and the headers.
  static fromRequest(req: Request): Selection {
    const url = new URL(req.url);
    const fromUrl = merge(
      parseSelect(selectionPath(url.pathname)),
      parseSelect(url.searchParams.get("select") ?? ""),
      parsePlain((name) => url.searchParams.get(name)),
    );
    const fromHeaders = merge(
      parseSelect(req.headers.get(`${HEADER_PREFIX}select`) ?? ""),
      parsePlain((name) =>
        req.headers.get(HEADER_PREFIX + (HEADER_NAMES[name] ?? name))
      ),
    );

    return new Selection(
      fromUrl.components,
      fromHeaders.components,
      merge(fromUrl, fromHeaders).settings,
    );
  }

  // Parses the full selection syntax, as used in the path.
  static parse(text: string): Selection {
    const parsed = parseSelect(text);
    return new Selection(parsed.components, [], parsed.settings);
  }

  // Returns the selected tool names in catalog order, whatever the flags say.
  toolNames(catalog: ToolCatalog, base: string[]): string[] {
    const { selected } = this.select(catalog, base);
    return catalog.toolNames.filter((name) => selected.has(name));
  }

  // Returns what is served; base is the tool list used when nothing selects tools.
  resolve(
    catalog: ToolCatalog,
    base: string[] = catalog.byPreset(DEFAULT_PRESET),
  ): ResolvedSelection {
    const flags = new Set(this.settings.flags);
    const flagMode = requestedMode(flags);
    const { selected, named } = this.select(catalog, base);

    const tools = catalog.toolNames.filter((name) => selected.has(name));
    // A standalone dynamic flag serves every tool through the dynamic tools.
    const allDynamic = flagMode === DYNAMIC_FLAG;
    const namedTools = allDynamic
      ? []
      : tools.filter((name) => named.has(name));
    const dynamicTools = allDynamic
      ? tools
      : tools.filter((name) => !named.has(name));

    return {
      mode: flagMode === "named" && dynamicTools.length > 0
        ? "dynamic"
        : flagMode,
      level: this.settings.levels.at(-1) ?? DEFAULT_DYNAMIC_LEVEL,
      tools,
      named: namedTools,
      dynamic: dynamicTools,
      public: flags.has(PUBLIC_FLAG),
      format: this.settings.formats.at(-1) ?? DEFAULT_FORMAT,
      features: FEATURE_FLAGS.filter((flag) => flags.has(flag)),
    };
  }

  // Selects from the URL, then narrows by the headers.
  private select(catalog: ToolCatalog, base: string[]): Resolved {
    const fromUrl = resolveComponents(this.url, catalog, base);
    if (this.header.length === 0) return fromUrl;

    const fromHeaders = resolveComponents(
      this.header,
      catalog,
      catalog.toolNames,
    );
    // With nothing in the URL, a header that selects tools is the selection.
    if (this.url.length === 0 && this.header.some((c) => c.action)) {
      return fromHeaders;
    }
    return {
      selected: intersect(fromUrl.selected, fromHeaders.selected),
      named: intersect(fromUrl.named, fromHeaders.named),
    };
  }
}

// Returns the name of a feature flag, or throws if it is not one.
export function featureFlag(name: string): string {
  const flag = FEATURE_FLAGS.find((f) => normalize(f) === normalize(name));
  if (!flag) {
    throw new SelectionError(
      "unknown_flag",
      `Unknown feature "${name}". Valid features: ${FEATURE_FLAGS.join(", ")}`,
      FEATURE_FLAGS,
    );
  }
  return flag;
}

// Returns the decoded part of the path after /mcp.
function selectionPath(pathname: string): string {
  const at = pathname.indexOf(MCP_PATH);
  const rest = at < 0 ? "" : pathname.slice(at + MCP_PATH.length);
  try {
    return decodeURIComponent(rest).replace(/^\/+|\/+$/g, "");
  } catch {
    throw new SelectionError(
      "invalid_component",
      `Malformed percent-encoding in "${rest}".`,
      KEYS,
    );
  }
}

function emptyParsed(): Parsed {
  return {
    components: [],
    settings: { flags: [], levels: [], formats: [] },
  };
}

// Parses "m_a,x_b/t_c/fl_d" into components and settings.
function parseSelect(text: string): Parsed {
  const parsed = emptyParsed();

  for (const part of text.split("/")) {
    const tokens = part.split(",").map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0) continue;

    const component: Component = { excludes: [] };
    for (const token of tokens) {
      const [key, value] = readToken(token);

      if (key === "fl") {
        for (const flagText of value.split(".")) {
          const flag = readFlag(flagText, parsed.settings);
          if (flag === DYNAMIC_FLAG) component.dynamic = true;
          else parsed.settings.flags.push(flag);
        }
      } else if (key === "f") {
        parsed.settings.formats.push(readFormat(value));
      } else if (key === "x") {
        component.excludes.push(value);
      } else {
        if (component.action) {
          throw new SelectionError(
            "multiple_actions",
            `"${part}" selects more than one preset, module or tool. Put each in its own component, separated by "/".`,
            KEYS,
          );
        }
        // An item with no key is a plain word.
        component.action = { kind: ACTION_KINDS[key] ?? "word", value };
      }
    }

    // Without an action, fl_dynamic applies to the whole selection.
    if (component.dynamic && !component.action) {
      parsed.settings.flags.push(DYNAMIC_FLAG);
      delete component.dynamic;
    }
    if (component.action || component.excludes.length > 0) {
      parsed.components.push(component);
    }
  }

  return parsed;
}

// Splits an item into its key and value; an item with no key is a plain word.
function readToken(token: string): [key: string, value: string] {
  const match = KEY_PATTERN.exec(token);
  if (match?.[1] && match[2]) return [match[1].toLowerCase(), match[2]];
  return normalize(token) === READONLY_WORD ? ["x", "write"] : ["word", token];
}

// Reads "name" or "dynamic:level", records a dynamic level and returns the flag name.
function readFlag(
  text: string,
  settings: Settings,
  valid: string[] = FLAGS,
): string {
  const colon = text.indexOf(":");
  const name = colon < 0 ? text : text.slice(0, colon);
  const value = colon < 0 ? undefined : text.slice(colon + 1);
  const flag = valid.find((f) => normalize(f) === normalize(name));
  if (!flag) {
    throw new SelectionError(
      "unknown_flag",
      `Unknown flag "${name}". Valid flags: ${valid.join(", ")}`,
      valid,
    );
  }

  if (flag === DYNAMIC_FLAG) {
    settings.levels.push(readLevel(value));
  } else if (value !== undefined) {
    throw new SelectionError(
      "invalid_value",
      `Flag "${flag}" does not take a value.`,
    );
  }
  return flag;
}

// A dynamic flag with no level means the default level.
function readLevel(value: string | undefined): DynamicLevel {
  if (value === undefined) return DEFAULT_DYNAMIC_LEVEL;
  const level = DYNAMIC_LEVELS.find((l) => String(l) === value.trim());
  if (!level) {
    throw new SelectionError(
      "invalid_value",
      `"${value}" is not a dynamic level. Valid levels: ${
        DYNAMIC_LEVELS.join(", ")
      }`,
      DYNAMIC_LEVELS.map(String),
    );
  }
  return level;
}

function readFormat(value: string): Format {
  const format = FORMATS.find((f) => f === normalize(value));
  if (!format) {
    throw new SelectionError(
      "invalid_value",
      `Unknown format "${value}". Valid formats: ${FORMATS.join(", ")}`,
      FORMATS,
    );
  }
  return format;
}

function readBoolean(name: string, value: string | null): boolean {
  const text = (value ?? "").trim().toLowerCase();
  if (["true", "1"].includes(text)) return true;
  if (["", "false", "0"].includes(text)) return false;
  throw new SelectionError(
    "invalid_value",
    `"${value}" is not a valid value for ${name}.`,
    ["true", "false"],
  );
}

// Converts the plain parameters into components and settings.
function parsePlain(get: (name: string) => string | null): Parsed {
  const parsed = emptyParsed();
  const { components, settings } = parsed;
  const list = (name: string) =>
    (get(name) ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  const actions = (name: string, kind: Action["kind"]) =>
    list(name).map((value) => ({ action: { kind, value }, excludes: [] }));

  components.push(
    ...actions("modules", "module"),
    ...actions("preset", "preset"),
    ...actions("tools", "tool"),
  );

  const excludes = list("exclude");
  if (readBoolean("readonly", get("readonly"))) excludes.push("write");
  if (excludes.length > 0) components.push({ excludes });

  for (const text of list("mode")) {
    settings.flags.push(readFlag(text, settings, [...MODE_FLAGS, PUBLIC_FLAG]));
  }
  for (const text of list("features")) {
    settings.flags.push(readFlag(text, settings, FEATURE_FLAGS));
  }
  if (readBoolean("insiders", get("insiders"))) settings.flags.push("insiders");
  settings.formats.push(...list("format").map(readFormat));

  return parsed;
}

function merge(...all: Parsed[]): Parsed {
  return {
    components: all.flatMap((p) => p.components),
    settings: {
      flags: all.flatMap((p) => p.settings.flags),
      levels: all.flatMap((p) => p.settings.levels),
      formats: all.flatMap((p) => p.settings.formats),
    },
  };
}

// Returns the one mode the flags ask for.
function requestedMode(flags: Set<string>): Mode {
  const modes = MODE_FLAGS.filter((flag) => flags.has(flag));
  if (modes.length > 1) {
    throw new SelectionError(
      "conflicting_modes",
      `More than one mode requested: ${modes.join(", ")}. Use one.`,
      MODE_FLAGS,
    );
  }
  return (modes[0] as Mode | undefined) ?? "named";
}

function intersect(a: Set<string>, b: Set<string>): Set<string> {
  return new Set([...a].filter((name) => b.has(name)));
}

// Unions the action components, then applies the excludes that have no action.
function resolveComponents(
  components: Component[],
  catalog: ToolCatalog,
  base: string[],
): Resolved {
  const actions = components.filter((c) => c.action);
  let selected = new Set<string>(actions.length === 0 ? base : []);
  // Tools from components not marked dynamic; a tool in both stays named.
  const named = new Set<string>(selected);

  for (const component of actions) {
    let names = expand(component.action as Action, catalog);
    for (const exclude of component.excludes) {
      names = applyExclude(names, exclude, catalog);
    }
    for (const name of names) {
      selected.add(name);
      if (!component.dynamic) named.add(name);
    }
  }

  for (const component of components) {
    if (component.action) continue;
    for (const exclude of component.excludes) {
      selected = new Set(applyExclude([...selected], exclude, catalog));
    }
  }

  return { selected, named: intersect(named, selected) };
}

// Returns the tool names an action selects.
function expand(action: Action, catalog: ToolCatalog): string[] {
  const { kind, value } = action;

  if (kind === "tool") {
    const name = catalog.findTool(value);
    if (!name) {
      throw new SelectionError(
        "unknown_tool",
        `Unknown tool "${value}".`,
        catalog.toolNames,
      );
    }
    return [name];
  }

  if (kind === "module") return expandModule(value, catalog);

  const preset = catalog.findPreset(value);
  if (preset) {
    return preset === ALL_PRESET ? catalog.toolNames : catalog.byPreset(preset);
  }
  if (kind === "preset") {
    throw new SelectionError(
      "unknown_preset",
      `Unknown preset "${value}". Valid presets: ${catalog.presets.join(", ")}`,
      catalog.presets,
    );
  }

  if (catalog.findModule(value.split(":")[0] ?? "")) {
    return expandModule(value, catalog);
  }
  const words = [...catalog.presets, ...catalog.modules, READONLY_WORD];
  throw new SelectionError(
    "invalid_component",
    `Cannot read "${value}". Use one of: ${words.join(", ")}, or an item starting with one of: ${
      KEYS.join(", ")
    }`,
    words,
  );
}

// Returns the tools of "module" or "module:sub-module".
function expandModule(value: string, catalog: ToolCatalog): string[] {
  const [moduleName = "", subModule] = value.split(":");
  const module = catalog.findModule(moduleName);
  if (!module) {
    throw new SelectionError(
      "unknown_module",
      `Unknown module "${moduleName}". Valid modules: ${
        catalog.modules.join(", ")
      }`,
      catalog.modules,
    );
  }
  if (subModule === undefined) {
    return catalog.byModule(module);
  }

  const found = catalog.findSubModules(`${module}:${subModule}`);
  if (found.length === 0) {
    const valid = catalog.subModules.filter((s) => s.startsWith(`${module}:`));
    throw new SelectionError(
      "unknown_submodule",
      `Unknown sub-module "${value}". Valid sub-modules: ${valid.join(", ")}`,
      valid,
    );
  }
  return catalog.bySubModules(found);
}

// Removes what an exclude names: a tier, a sub-module or a tool.
function applyExclude(
  names: string[],
  exclude: string,
  catalog: ToolCatalog,
): string[] {
  const tier = normalize(exclude);
  if (tier === "write") {
    return names.filter((name) => catalog.get(name)?.tier === "read");
  }
  if (tier === "destructive") {
    return names.filter((name) => catalog.get(name)?.tier !== "destructive");
  }

  const subModules = catalog.findSubModules(exclude);
  if (subModules.length > 0) {
    const removed = new Set(catalog.bySubModules(subModules));
    return names.filter((name) => !removed.has(name));
  }
  const tool = catalog.findTool(exclude);
  if (tool) {
    return names.filter((name) => name !== tool);
  }

  const valid = ["write", "destructive", ...catalog.subModules];
  throw new SelectionError(
    "unknown_exclude",
    `Unknown exclude "${exclude}". Use a tool name or one of: ${
      valid.join(", ")
    }`,
    valid,
  );
}
