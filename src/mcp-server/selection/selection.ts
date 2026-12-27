/*
 * Parses a tool selection from a request and resolves it to tool names.
 *
 * A selection is components separated by "/", each a list of items separated
 * by ",". Components add up; an exclude or a dynamic flag inside a component
 * applies to that component, and in a component of its own to the whole
 * selection. The reasons behind the rules are in AGENT.md, "Why selection
 * works this way".
 */

import type { Catalog } from "./catalog-core.js";
import { SelectionError } from "./errors.js";
import { DEFAULT_PRESET } from "./groups.js";
import {
  EXCLUDE_SIGN,
  KEY_PATTERN,
  KEYS,
  nameKey,
  READONLY_WORD,
  TIERS,
} from "./names.js";

export type Mode = "named" | "dynamic" | "code";

// How the dynamic tools are laid out: 1 one tool, 2 an executor per tier, 3 one executor.
export type DynamicLevel = 1 | 2 | 3;

export type Format = "json" | "csv" | "auto";

// How much of a tool or parameter definition is shown, from least to most.
export const LEVELS = ["low", "eco", "good", "best", "max"] as const;
export type Level = typeof LEVELS[number];
const DESCRIPTION = ":description";
// A level, or a level with the complete tool description.
export type Quality = Level | `${Exclude<Level, "max">}${typeof DESCRIPTION}`;
export const levelOf = (q: Quality): Level => q.split(":")[0] as Level;
export const hasDescription = (q: Quality): boolean => q.endsWith(DESCRIPTION);
export const qualityOf = (level: Level, description: boolean): Quality =>
  description && level !== "max" ? `${level}${DESCRIPTION}` : level;
export const QUALITIES: Quality[] = LEVELS.flatMap((level) => [...new Set([level, qualityOf(level, true)])]);

export type ToolQuality = {
  level: Quality;
  // Parameters with a level of their own, by name.
  parameters?: Record<string, Level>;
};

export const FULL: ToolQuality = { level: "max" };

// The quality of a tool; one with none of its own is shown in full.
export function qualityFor(quality: Record<string, ToolQuality> | undefined, name: string): ToolQuality {
  return quality && Object.hasOwn(quality, name) ? quality[name]! : FULL;
}

// The quality a tool is described at: at low, its search result already says as much.
// A listed tool is described with more than the tool list shows.
export function describedQuality(quality: ToolQuality, listed = false): ToolQuality {
  const at = (level: Level) => ({ ...quality, level: qualityOf(level, hasDescription(quality.level)) });
  const level = levelOf(quality.level);
  if (level === "low") return at("eco");
  if (!listed) return quality;
  return level === "eco" ? at("good") : FULL;
}

const LEVEL_TEXT: Record<Level, string> = {
  max: "complete",
  best: "every parameter, with the first sentence of its text",
  good: "every parameter, with a sentence only where the model writes free text",
  eco: "mandatory and common parameters",
  low: "name and summary",
};

// Says what a definition at a quality has.
export function qualityText(q: Quality): string {
  if (!hasDescription(q)) return LEVEL_TEXT[levelOf(q)];
  return levelOf(q) === "low" ? "name and complete description" : `complete description, and ${LEVEL_TEXT[levelOf(q)]}`;
}

// How many of the best search results carry their input schema.
export type InlineSchemas = number | "all";

export type Action = {
  // A word is a preset or a module, decided when it is resolved.
  kind: "module" | "preset" | "tool" | "word";
  value: string;
};

export type Component = {
  action?: Action;
  excludes: string[];
  // Serve this component's tools through the dynamic tools.
  // Kept per component so one selection can list some tools and search the rest.
  dynamic?: boolean;
  // How much of this component's tool definitions is shown.
  quality?: Quality;
};

// The level of one parameter; it selects no tool.
export type ParameterQuality = {
  tool: string;
  parameter: string;
  quality: Level;
};

// What a request asks for besides tools, each list in the order given.
export type Settings = {
  flags: string[];
  levels: DynamicLevel[];
  // A dynamic flag was given without a level. A request reads that as the
  // default level; a limit reads it as "every level is allowed".
  anyLevel?: boolean;
  formats: Format[];
  // One for each inline schemas flag; undefined when it was given without a value.
  inlineSchemas: (InlineSchemas | undefined)[];
  // Levels of the whole selection.
  qualities: Quality[];
  parameterQualities: ParameterQuality[];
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
  // Dynamic mode comes from a preset, not from a flag of the request.
  // The policy adapts such a request to the limit instead of refusing it:
  // a client that asked for nothing must not get an error.
  presetDynamic?: boolean;
  // The tool list may be read without credentials.
  public: boolean;
  // Output format of the tools that return a list.
  format: Format;
  features: string[];
  // Set when the inline schemas flag is on.
  inlineSchemas?: InlineSchemas;
  // True when the request gives no number of inline schemas.
  bareInlineSchemas?: boolean;
  // The served tools whose definition is not shown in full.
  quality?: Record<string, ToolQuality>;
};

type Resolved = {
  selected: Set<string>;
  named: Set<string>;
};

type Parsed = {
  components: Component[];
  settings: Settings;
};

const SELECTION_PATHS = ["/mcp", "/sse"];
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
export const FORMATS: Format[] = ["json", "csv", "auto"];
const DEFAULT_FORMAT: Format = "json";
const DEFAULT_QUALITY: Quality = "max";
// What a bare q_auto means.
const DEFAULT_AUTO_QUALITY: Level = "good";
const AUTO_QUALITY = "auto";
const LEVEL_VALUES = [
  "max",
  AUTO_QUALITY,
  ...[...LEVELS].reverse().filter((q) => q !== "max").map((q) => `${AUTO_QUALITY}:${q}`),
];
export const QUALITY_VALUES = [
  ...LEVEL_VALUES,
  ...LEVEL_VALUES.filter((value) => value !== "max").map((value) => value + DESCRIPTION),
];

// Returns the value of a q_ item or ?quality= for a level.
export function qualityValue(q: Quality): string {
  if (q === DEFAULT_QUALITY) return q;
  const level = levelOf(q);
  return (level === DEFAULT_AUTO_QUALITY ? AUTO_QUALITY : `${AUTO_QUALITY}:${level}`)
    + (hasDescription(q) ? DESCRIPTION : "");
}

export const DEFAULT_INLINE_SCHEMAS = 5;
const ALL_RESULTS = "all";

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
  // Used for limits and excludes, where only the set of tools matters and the
  // listed/dynamic split of a preset is ignored.
  toolNames(catalog: Catalog, base: string[]): string[] {
    const { selected } = this.select(catalog, listed(base));
    return catalog.toolNames.filter((name) => selected.has(name));
  }

  // Returns what is served; base is the tool list used when nothing selects tools,
  // the default preset unless given.
  resolve(catalog: Catalog, base?: string[]): ResolvedSelection {
    const flags = new Set(this.settings.flags);
    const flagMode = requestedMode(flags);
    const { selected, named } = this.select(
      catalog,
      base ? listed(base) : resolvePreset(DEFAULT_PRESET, catalog, []),
    );

    const tools = catalog.toolNames.filter((name) => selected.has(name));
    // A standalone dynamic flag serves every tool through the dynamic tools,
    // including the ones a preset would list.
    const allDynamic = flagMode === DYNAMIC_FLAG;
    const namedTools = allDynamic
      ? []
      : tools.filter((name) => named.has(name));
    const dynamicTools = allDynamic
      ? tools
      : tools.filter((name) => !named.has(name));

    return {
      // A dynamic component is enough to make the mode dynamic.
      mode: flagMode === "named" && dynamicTools.length > 0
        ? "dynamic"
        : flagMode,
      // The last level wins, so a header can override the URL.
      level: this.settings.levels.at(-1) ?? DEFAULT_DYNAMIC_LEVEL,
      tools,
      named: namedTools,
      dynamic: dynamicTools,
      // Every dynamic flag of the request records a level; preset definitions
      // are parsed apart, so no level means the request has no such flag.
      presetDynamic: dynamicTools.length > 0
        && this.settings.levels.length === 0,
      public: flags.has(PUBLIC_FLAG),
      format: this.settings.formats.at(-1) ?? DEFAULT_FORMAT,
      features: FEATURE_FLAGS.filter((flag) => flags.has(flag)),
      ...inlineSchemasOf(this.settings),
      bareInlineSchemas: this.settings.inlineSchemas.at(-1) === undefined,
      ...this.toolQualities(catalog, tools),
    };
  }

  // Resolves the level of each tool: a parameter's or tool's own level, then the
  // one of the last preset or module that selects it, then the one of the whole
  // selection. At the same step a header wins over the URL.
  private toolQualities(
    catalog: Catalog,
    tools: string[],
  ): Pick<ResolvedSelection, "quality"> {
    const { qualities, parameterQualities } = this.settings;
    const fallback = qualities.at(-1) ?? DEFAULT_QUALITY;
    const isTool = (c: Component) => c.action?.kind === "tool" && c.quality;

    const own = new Map<string, Quality>();
    for (const { action, quality } of [...this.url, ...this.header].filter(isTool)) {
      own.set(catalog.findTool(action!.value)!, quality!);
    }
    const parameters = new Map<string, Record<string, Level>>();
    for (const { tool, parameter, quality } of parameterQualities) {
      const [name, known] = findParameter(catalog, tool, parameter);
      parameters.set(name, { ...parameters.get(name), [known]: quality });
    }

    const groupsOf = (components: Component[]) =>
      components.filter((c) => c.action && !isTool(c))
        .map((c) => ({ quality: c.quality, dynamic: c.dynamic, part: componentTools(c, catalog, []) }));
    const url = groupsOf(this.url);
    const header = groupsOf(this.header);
    // Undefined when no component that selects the tool has a level.
    const groupLevel = (groups: typeof url, name: string): Quality | undefined => {
      const mine = groups.filter((g) => g.part.selected.has(name));
      if (!mine.some((g) => g.quality)) return undefined;
      // Listed wins over dynamic and brings its own level.
      const listing = mine.filter((g) => !g.dynamic && g.part.named.has(name));
      return (listing.length > 0 ? listing : mine).at(-1)!.quality ?? fallback;
    };

    const quality: Record<string, ToolQuality> = {};
    for (const name of tools) {
      const level = own.get(name) ?? groupLevel(header, name)
        ?? groupLevel(url, name) ?? fallback;
      const levels = Object.entries(parameters.get(name) ?? {})
        // A tool shown in full already shows its parameters in full.
        .filter(([, q]) => q !== DEFAULT_QUALITY || level !== DEFAULT_QUALITY);
      if (level === DEFAULT_QUALITY && levels.length === 0) continue;
      quality[name] = {
        level,
        ...(levels.length > 0 ? { parameters: Object.fromEntries(levels) } : {}),
      };
    }
    return Object.keys(quality).length > 0 ? { quality } : {};
  }

  // Selects from the URL, then narrows by the headers.
  // Headers only narrow so that a URL handed to a user is an outer bound a
  // client setting cannot widen.
  private select(catalog: Catalog, base: Resolved): Resolved {
    const fromUrl = resolveComponents(this.url, catalog, base);
    if (this.header.length === 0) return fromUrl;

    // Headers start from every tool, not the default preset: a header with
    // only an exclude must not cut the URL's selection down to the default.
    const fromHeaders = resolveComponents(
      this.header,
      catalog,
      listed(catalog.toolNames),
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

export type SharedQuality = {
  // The level most of the tools, or of their groups, have.
  quality: Quality;
  // The tools that differ from it, or have parameters with a level of their own.
  qualities: Record<string, ToolQuality>;
};

// Returns the most common level; the fuller one wins a tie.
export function mostCommon(levels: Quality[]): Quality {
  const count = (q: Quality) => levels.filter((level) => level === q).length;
  return [...QUALITIES].reverse().reduce((a, b) => count(b) > count(a) ? b : a);
}

// Splits the levels of some tools into the most common one and the rest.
// With groups, the level most groups have, so one large group does not decide for all.
export function sharedQuality(
  tools: string[],
  quality?: Record<string, ToolQuality>,
  groupOf: (tool: string) => string = () => "",
): SharedQuality {
  const groups = new Map<string, Quality[]>();
  for (const name of tools) {
    const group = groupOf(name);
    groups.set(group, [...(groups.get(group) ?? []), qualityFor(quality, name).level]);
  }
  return relativeQuality(tools, quality, mostCommon([...groups.values()].map(mostCommon)));
}

// Splits the levels of some tools into a shared one and the tools that differ from it.
export function relativeQuality(
  tools: string[],
  quality: Record<string, ToolQuality> | undefined,
  shared: Quality,
): SharedQuality {
  const own = tools.map((name) => [name, qualityFor(quality, name)] as const)
    .filter(([, q]) => q.level !== shared || q.parameters);
  return { quality: shared, qualities: Object.fromEntries(own) };
}

// Reads a list of feature flags with their values, or throws if one is not a feature.
export function parseFeatures(features: string[]): Settings {
  const { settings } = emptyParsed();
  for (const text of features) {
    settings.flags.push(readFlag(text, settings, FEATURE_FLAGS));
  }
  return settings;
}

// Returns the inline schemas setting when its flag is on; the last one given wins.
export function inlineSchemasOf(
  { inlineSchemas }: Settings,
): Pick<ResolvedSelection, "inlineSchemas"> {
  return inlineSchemas.length > 0
    ? { inlineSchemas: inlineSchemas.at(-1) ?? DEFAULT_INLINE_SCHEMAS }
    : {};
}

// Returns the decoded part of the path after /mcp, or after /sse, in lower case.
function selectionPath(pathname: string): string {
  const path = pathname.toLowerCase();
  const prefix = SELECTION_PATHS.find((p) => path.includes(p));
  const rest = prefix ? path.slice(path.indexOf(prefix) + prefix.length) : "";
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
    settings: {
      flags: [],
      levels: [],
      formats: [],
      inlineSchemas: [],
      qualities: [],
      parameterQualities: [],
    },
  };
}

// Parses "m_a,x_b/t_c/fl_d" into components and settings.
function parseSelect(text: string): Parsed {
  const parsed = emptyParsed();

  for (const part of text.split("/")) {
    const tokens = part.split(",").map((t) => t.trim()).filter(Boolean);
    if (tokens.length === 0) continue;

    const component: Component = { excludes: [] };
    // "tool.parameter" of an op_ item.
    let parameter: string | undefined;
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
        component.excludes.push(readExclude(value));
      } else if (key === "q") {
        component.quality = readQuality(value);
      } else {
        if (component.action || parameter) {
          throw new SelectionError(
            "multiple_actions",
            `"${part}" selects more than one preset, module or tool. Put each in its own component, separated by "/".`,
            KEYS,
          );
        }
        if (key === "op" && value.includes(".")) {
          parameter = value;
          continue;
        }
        // An item with no key is a plain word.
        component.action = { kind: ACTION_KINDS[key] ?? "word", value };
      }
    }

    if (parameter) {
      parsed.settings.parameterQualities.push(parameterQuality(parameter, component));
      continue;
    }
    // Without an action, a level applies to the whole selection.
    if (component.quality && !component.action) {
      parsed.settings.qualities.push(component.quality);
      delete component.quality;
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
// A leading "-" is the readable form of x_, and "readonly" of x_write.
export function readToken(token: string): [key: string, value: string] {
  if (token.startsWith(EXCLUDE_SIGN) && token.length > EXCLUDE_SIGN.length) {
    return ["x", token.slice(EXCLUDE_SIGN.length)];
  }
  const match = KEY_PATTERN.exec(token);
  if (match?.[1] && match[2]) return [match[1].toLowerCase(), match[2]];
  return nameKey(token) === READONLY_WORD ? ["x", "write"] : ["word", token];
}

// Reads "name" or "name:value", records the value and returns the flag name.
function readFlag(
  text: string,
  settings: Settings,
  valid: string[] = FLAGS,
): string {
  const colon = text.indexOf(":");
  const name = colon < 0 ? text : text.slice(0, colon);
  const value = colon < 0 ? undefined : text.slice(colon + 1);
  const flag = valid.find((f) => nameKey(f) === nameKey(name));
  if (!flag) {
    throw new SelectionError(
      "unknown_flag",
      `Unknown flag "${name}". Valid flags: ${valid.join(", ")}`,
      valid,
    );
  }

  if (flag === DYNAMIC_FLAG) {
    settings.levels.push(readLevel(value));
    if (value === undefined) settings.anyLevel = true;
  } else if (flag === INLINE_SCHEMAS_FLAG) {
    settings.inlineSchemas.push(value === undefined ? undefined : readInlineSchemas(value));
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

function readInlineSchemas(value: string): InlineSchemas {
  const text = value.trim().toLowerCase();
  if (text === ALL_RESULTS) return ALL_RESULTS;
  if (/^[1-9]\d{0,3}$/.test(text)) return Number(text);
  throw new SelectionError(
    "invalid_value",
    `"${value}" is not a number of search results. Use a whole number from 1 to 9999, or ${ALL_RESULTS}.`,
    ["1", String(DEFAULT_INLINE_SCHEMAS), ALL_RESULTS],
  );
}

function readFormat(value: string): Format {
  const format = FORMATS.find((f) => f === nameKey(value));
  if (!format) {
    throw new SelectionError(
      "invalid_value",
      `Unknown format "${value}". Valid formats: ${FORMATS.join(", ")}`,
      FORMATS,
    );
  }
  return format;
}

// Reads "max", "auto" or "auto:level", the last two also with ":description".
export function readQuality(value: string): Quality {
  const text = nameKey(value);
  // auto:max is accepted and never shown.
  const known = QUALITIES.find((q) => text === qualityValue(q) || text === `${AUTO_QUALITY}:${q}`);
  if (known) return known;
  throw new SelectionError(
    "invalid_value",
    `Unknown quality "${value}". Valid values: ${QUALITY_VALUES.join(", ")}`,
    QUALITY_VALUES,
  );
}

// Refuses an exclude that names a parameter.
function readExclude(value: string): string {
  if (!value.includes(".")) return value;
  throw new SelectionError(
    "unknown_exclude",
    `Cannot exclude "${value}": only tools can be excluded. To hide a parameter, use op_${
      value.replace(/^op_/i, "")
    },q_auto:low.`,
  );
}

// Returns the level of one parameter from a component such as "op_search-assets.expression,q_max".
function parameterQuality(
  text: string,
  { quality, dynamic, excludes }: Component,
): ParameterQuality {
  if (!quality || hasDescription(quality) || dynamic || excludes.length > 0) {
    throw new SelectionError(
      "invalid_component",
      `"op_${text}" sets how much of one parameter is shown. It needs a q_ value without ${DESCRIPTION} and takes no exclude or ${DYNAMIC_FLAG} flag, for example op_${text},q_max.`,
      LEVEL_VALUES.map((value) => `q_${value}`),
    );
  }
  const dot = text.indexOf(".");
  return { tool: text.slice(0, dot), parameter: text.slice(dot + 1), quality: levelOf(quality) };
}

// Returns the names of a tool and of one of its parameters, as the catalog has them.
function findParameter(
  catalog: Catalog,
  tool: string,
  parameter: string,
): [tool: string, parameter: string] {
  const name = catalog.findTool(tool);
  if (!name) {
    throw new SelectionError(
      "unknown_tool",
      `Unknown tool "${tool}".`,
      catalog.toolNames,
    );
  }
  const valid = catalog.parameterNames(name);
  const known = valid.find((p) => nameKey(p) === nameKey(parameter));
  if (!known) {
    throw new SelectionError(
      "unknown_parameter",
      `Unknown parameter "${parameter}" of ${name}. Valid parameters: ${valid.join(", ") || "none"}`,
      valid,
    );
  }
  return [name, known];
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

  const excludes = list("exclude").map(readExclude);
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
  settings.qualities.push(...list("quality").map(readQuality));

  return parsed;
}

function merge(...all: Parsed[]): Parsed {
  return {
    components: all.flatMap((p) => p.components),
    settings: {
      flags: all.flatMap((p) => p.settings.flags),
      levels: all.flatMap((p) => p.settings.levels),
      anyLevel: all.some((p) => p.settings.anyLevel),
      formats: all.flatMap((p) => p.settings.formats),
      inlineSchemas: all.flatMap((p) => p.settings.inlineSchemas),
      qualities: all.flatMap((p) => p.settings.qualities),
      parameterQualities: all.flatMap((p) => p.settings.parameterQualities),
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

// Returns tool names as a selection in which every tool is listed.
function listed(names: string[]): Resolved {
  return { selected: new Set(names), named: new Set(names) };
}

// Returns the tool names of a preset, listed or dynamic.
export function presetTools(catalog: Catalog, preset: string): string[] {
  return [...resolvePreset(preset, catalog, []).selected];
}

// Unions the action components, then applies the excludes that have no action.
// The trail holds the presets being expanded.
// With no action the base is used, so excludes and flags alone narrow the
// default instead of replacing it.
function resolveComponents(
  components: Component[],
  catalog: Catalog,
  base: Resolved,
  trail: string[] = [],
): Resolved {
  const actions = components.filter((c) => c.action);
  let selected = new Set<string>(actions.length === 0 ? base.selected : []);
  // Tools not served through the dynamic tools; a tool in both stays named.
  // Listed wins because asking for a tool by name is the more specific request.
  const named = new Set<string>(actions.length === 0 ? base.named : []);

  for (const component of actions) {
    const part = componentTools(component, catalog, trail);
    for (const name of part.selected) {
      selected.add(name);
      if (!component.dynamic && part.named.has(name)) named.add(name);
    }
  }

  for (const component of components) {
    if (component.action) continue;
    for (const exclude of component.excludes) {
      selected = new Set(applyExclude([...selected], exclude, catalog, trail));
    }
  }

  return { selected, named: intersect(named, selected) };
}

// Returns the tools of a component with an action, after its own excludes.
function componentTools(
  component: Component,
  catalog: Catalog,
  trail: string[],
): Resolved {
  const { selected, named } = expand(component.action as Action, catalog, trail);
  let names = [...selected];
  for (const exclude of component.excludes) {
    names = applyExclude(names, exclude, catalog, trail);
  }
  return { selected: new Set(names), named };
}

// Returns the tools an action selects, and which of them are listed.
function expand(
  action: Action,
  catalog: Catalog,
  trail: string[],
): Resolved {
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
    return listed([name]);
  }

  if (kind === "module") return listed(expandModule(value, catalog));

  // A plain word names a preset before a module. Presets carry the names of
  // the servers that preceded this one, and those URLs must keep their tools;
  // m_<name> reaches a module that shares the name.
  const preset = catalog.findPreset(value);
  if (preset) return resolvePreset(preset, catalog, trail);
  if (kind === "preset") {
    throw new SelectionError(
      "unknown_preset",
      `Unknown preset "${value}". Valid presets: ${catalog.presets.join(", ")}`,
      catalog.presets,
    );
  }

  if (catalog.findModule(value.split(":")[0] ?? "")) {
    return listed(expandModule(value, catalog));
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

// Returns the tools of a preset, resolving one written as a selection.
// Presets are written as selections so they follow their modules and each
// other when tools are added.
// Such a preset may mark a component dynamic; it carries no other flag,
// format or quality, because those apply to the whole connection and would change every
// selection the preset is combined with. A level in a definition is ignored.
function resolvePreset(
  preset: string,
  catalog: Catalog,
  trail: string[],
): Resolved {
  const definition = catalog.presetDefinition(preset);
  if (typeof definition !== "string") return listed(definition);

  if (trail.includes(preset)) {
    throw new Error(
      `Preset "${preset}" refers to itself: ${[...trail, preset].join(" -> ")}`,
    );
  }
  const { components, settings } = parseSelect(definition);
  if (
    settings.flags.length > 0 || settings.formats.length > 0
    || settings.qualities.length > 0 || settings.parameterQualities.length > 0
    || components.some((c) => c.quality)
  ) {
    throw new Error(
      `Preset "${preset}" may only select tools and mark a component dynamic`,
    );
  }
  return resolveComponents(components, catalog, listed([]), [...trail, preset]);
}

// Returns the tools of "module" or "module:sub-module".
function expandModule(value: string, catalog: Catalog): string[] {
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

  const found = catalog.findSubModule(`${module}:${subModule}`);
  if (!found) {
    const valid = catalog.subModules.filter((s) => s.startsWith(`${module}:`));
    throw new SelectionError(
      "unknown_submodule",
      `Unknown sub-module "${value}". Valid sub-modules: ${valid.join(", ")}`,
      valid,
    );
  }
  return catalog.bySubModule(found);
}

// Removes what an exclude names: a tier, or anything a selection can include.
// Tiers are checked first, so "write" and "destructive" are reserved names.
function applyExclude(
  names: string[],
  exclude: string,
  catalog: Catalog,
  trail: string[],
): string[] {
  const tier = nameKey(exclude);
  if (tier === "write") {
    return names.filter((name) => catalog.get(name)?.tier === "read");
  }
  if (tier === "destructive") {
    return names.filter((name) => catalog.get(name)?.tier !== "destructive");
  }

  const removed = new Set(excludedTools(exclude, catalog, trail));
  return names.filter((name) => !removed.has(name));
}

// Returns the tools of an exclude: a keyed item, or a word read as a preset, a module or a tool.
// A sub-module is accepted by its full name only (module:sub-module), since
// short names repeat across modules.
function excludedTools(
  exclude: string,
  catalog: Catalog,
  trail: string[],
): string[] {
  const [key, value] = readToken(exclude);
  const kind = ACTION_KINDS[key];
  if (kind) return [...expand({ kind, value }, catalog, trail).selected];

  if (key === "word") {
    const isGroup = catalog.findPreset(value)
      ?? catalog.findModule(value.split(":")[0] ?? "");
    if (isGroup) {
      return [...expand({ kind: "word", value }, catalog, trail).selected];
    }
    const tool = catalog.findTool(value);
    if (tool) return [tool];
  }

  const valid = [
    ...TIERS,
    ...catalog.presets,
    ...catalog.modules,
    ...catalog.subModules,
  ];
  throw new SelectionError(
    "unknown_exclude",
    `Unknown exclude "${exclude}". Use a tool name or one of: ${
      valid.join(", ")
    }`,
    valid,
  );
}
