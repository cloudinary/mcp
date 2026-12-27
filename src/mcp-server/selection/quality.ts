/*
 * Shorter tool definitions: what a tool shows at each quality level.
 */

import type { McpServer, StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { CatalogEntry } from "./catalog.js";
import { nameKey } from "./names.js";
import {
  choiceOf,
  choicesOf,
  flatPath,
  inputOf,
  inputSchemaOf,
  type JsonSchema,
  nestArguments,
  type Parameter,
  parametersOf,
  propertiesOf,
  wrappedObjects,
} from "./parameters.js";
import { hasDescription, type Level, levelOf, type Quality, type ToolQuality } from "./selection.js";

const UPLOAD_PARAMETERS = [
  "public_id",
  "overwrite",
  "asset_folder",
  "tags",
  "type",
  "unique_filename",
  "format",
  "display_name",
];

// Optional parameters that eco shows with the mandatory ones.
export const COMMON_PARAMETERS: Record<string, string[]> = {
  "upload-asset": UPLOAD_PARAMETERS,
  "sign-upload": UPLOAD_PARAMETERS,
  "asset-update": ["asset_folder", "display_name", "context", "tags"],
  "search-assets": ["expression", "fields", "max_results", "sort_by"],
  "delete-asset": ["invalidate"],
  "list-images": ["fields", "type", "prefix", "public_ids"],
  "manage-asset-tags": ["tags"],
  "manage-asset-context": ["context"],
  "create-collection": ["configuration"],
};

// Parameters that keep their full text at best, good and eco.
export const FULL_PARAMETERS: Record<string, string[]> = {
  "search-assets": ["expression"],
};

export const FULL: ToolQuality = { level: "max" };

export type Definition = {
  description: string;
  inputSchema: JsonSchema | null;
};

// Schema keywords that tell the model nothing it can use.
const NOISE = new Set([
  "$schema",
  "title",
  "examples",
  "pattern",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "propertyNames",
]);

// Returns the first paragraph of a tool description.
export function summary(description: string): string {
  return description.split(/\n\s*\n/)[0]?.trim() ?? "";
}

// Returns the first sentence, whole; a blank line or a list item also ends it.
export function firstSentence(text: string): string {
  const [block = ""] = text.trim().split(/\n\s*(?=\n|[-*•]\s|\d+\.\s)/);
  const line = block.replace(/\s+/g, " ").trim();
  return line.split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|vs)\.)\s+(?=[A-Z])/)[0] ?? "";
}

// True for a value the model writes as text of its own.
function isFreeText(schema: JsonSchema): boolean {
  if (schema["type"] === "string") {
    return !("enum" in schema || "const" in schema || "format" in schema);
  }
  return ["anyOf", "oneOf", "allOf"].some((key) =>
    ((schema[key] ?? []) as JsonSchema[]).some(isFreeText)
  );
}

function isNoise(key: string, value: unknown): boolean {
  return NOISE.has(key)
    || (key === "default" && (value === false || value === null))
    // The limits of a safe integer.
    || ((key === "minimum" || key === "maximum") && Math.abs(Number(value)) >= Number.MAX_SAFE_INTEGER);
}

// Removes the noise from a schema and shortens its descriptions.
function shorten(schema: JsonSchema, level: Level): JsonSchema {
  const visit = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(visit)
      : value !== null && typeof value === "object"
      ? shorten(value as JsonSchema, level)
      : value;
  const short: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    if (isNoise(key, value)) continue;
    if (key === "description") {
      if (level === "best" || isFreeText(schema)) short[key] = firstSentence(String(value));
    } else if (key === "properties" || key === "$defs") {
      short[key] = Object.fromEntries(
        Object.entries(value as JsonSchema).map(([name, inner]) => [name, visit(inner)]),
      );
    } else {
      short[key] = ["enum", "const", "default", "required"].includes(key) ? value : visit(value);
    }
  }
  return short;
}

const lists = (list: string[] | undefined, name: string) =>
  list?.some((item) => nameKey(item) === nameKey(name)) ?? false;

// The part of a quality that is about parameters.
type ParameterLevels = Omit<ToolQuality, "level"> & { level: Level };

// Returns the level one parameter is shown at.
function parameterLevel(tool: string, name: string, quality: ParameterLevels): Level {
  const own = quality.parameters?.[name];
  if (own) return own;
  return quality.level !== "low" && lists(FULL_PARAMETERS[tool], name)
    ? "max"
    : quality.level;
}

// Returns a parameter's schema at a level.
function showParameter(schema: JsonSchema, level: Level): JsonSchema {
  return level === "max" ? schema : shorten(schema, level);
}

// Keeps only the shared definitions the schema refers to.
function usedDefs(schema: unknown, defs: Record<string, JsonSchema>): Record<string, JsonSchema> {
  const used: Record<string, JsonSchema> = {};
  const visit = (value: unknown) => {
    for (const [, name = ""] of JSON.stringify(value).matchAll(/"#\/\$defs\/([^"]+)"/g)) {
      if (used[name] || !defs[name]) continue;
      used[name] = defs[name];
      visit(defs[name]);
    }
  };
  visit(schema);
  return used;
}

// Returns the input schema at a quality, and the parameters it leaves out.
function shortSchema(
  entry: CatalogEntry,
  schema: JsonSchema,
  quality: ParameterLevels,
): { inputSchema: JsonSchema; hidden: Parameter[] } {
  const tool = entry.def.name;
  const choices = choicesOf(entry).flat();
  const generated = new Map(propertiesOf(inputOf(entry)?.generated));
  const shown = new Set<string>();
  const levels = new Set<Quality>();

  // Returns an object schema with the parameters that are shown.
  const shortObject = (
    object: JsonSchema,
    show: (name: string, schema: JsonSchema, required: boolean) => JsonSchema | undefined,
  ): JsonSchema => {
    const required = (object["required"] ?? []) as string[];
    const kept = propertiesOf(object).flatMap(([name, property]) => {
      const short = show(name, property, required.includes(name));
      return short ? [[name, short] as const] : [];
    });
    const names = kept.map(([name]) => name);
    const { properties: _properties, required: _required, $defs: _defs, ...rest } = object;
    const keptRequired = required.filter((name) => names.includes(name));
    return {
      ...shorten(rest, quality.level === "max" ? "best" : quality.level),
      properties: Object.fromEntries(kept),
      ...(keptRequired.length > 0 ? { required: keptRequired } : {}),
    };
  };

  const showOne = (path: string, name: string, property: JsonSchema, required: boolean) => {
    const level = parameterLevel(tool, name, quality);
    if (level === "low") return undefined;
    const main = required || choices.includes(name) || lists(COMMON_PARAMETERS[tool], name);
    if (level === "eco" && !main) return undefined;
    shown.add(path);
    levels.add(level);
    return showParameter(property, level);
  };

  const short = shortObject(schema, (name, property, required) => {
    // Only an argument of the generated code can hold parameters.
    const wrapped = generated.has(name) ? wrappedObjects(property) : [];
    if (wrapped.length === 0) return showOne(name, name, property, required);
    const objects = wrapped.map(({ object, suffix }) =>
      shortObject(object, (inner, ...rest) => showOne(`${name}${suffix}.${inner}`, inner, ...rest))
    );
    // An optional request body with nothing to show is left out.
    if (!required && objects.every((o) => propertiesOf(o).length === 0)) return undefined;
    // A tool shown as only its name and summary has no body to describe.
    if (quality.level === "low" && objects.every((o) => propertiesOf(o).length === 0)) return undefined;
    if (wrapped[0]!.suffix) return { ...showParameter({ ...property, items: undefined }, quality.level), items: objects[0]! };
    return property["anyOf"]
      ? { ...showParameter({ ...property, anyOf: undefined }, quality.level), anyOf: objects }
      : objects[0]!;
  });

  const defs = usedDefs(short, (schema["$defs"] ?? {}) as Record<string, JsonSchema>);
  if (Object.keys(defs).length > 0) {
    short["$defs"] = levels.has("max") ? defs : shorten({ $defs: defs }, quality.level)["$defs"];
  }
  return { inputSchema: short, hidden: parametersOf(entry).filter((p) => !shown.has(p.path)) };
}

// Names the parameters a definition leaves out, and the list they go in.
function hiddenText(hidden: Parameter[]): string[] {
  const names = new Map<string, string[]>();
  for (const { path } of hidden) {
    const [list, inner] = path.split("[].");
    const text = inner ? `Also in each of ${list}` : "Also";
    names.set(text, [...(names.get(text) ?? []), inner ?? path]);
  }
  return [...names].map(([text, list]) => `${text}: ${list.join(", ")}.`);
}

const isFull = (quality: ToolQuality) => quality.level === "max" && !quality.parameters;

// Definitions without parameter levels, by tool and level; the catalog bounds their number.
const definitions = new WeakMap<object, Map<Quality, Definition>>();

// Returns the description and input schema of a tool at a quality.
export function definitionOf(entry: CatalogEntry, quality: ToolQuality): Definition {
  const { description, args } = entry.def;
  const schema = inputSchemaOf(entry);
  const choice = choiceOf(entry);
  if (isFull(quality)) {
    return { description: choice ? `${description.trim()}\n\n${choice}` : description, inputSchema: schema };
  }

  const cached = args && !quality.parameters ? definitions.get(args) ?? new Map() : undefined;
  const known = cached?.get(quality.level);
  if (known) return known;

  const level = levelOf(quality.level);
  const { inputSchema, hidden } = schema
    ? shortSchema(entry, schema, { ...quality, level })
    : { inputSchema: null, hidden: [] };
  // At low a tool has no text about its parameters.
  const notes = level === "low" ? [] : [...(choice ? [choice] : []), ...hiddenText(hidden)];
  const complete = level === "max" || hasDescription(quality.level);
  const text = complete ? description.trim() : summary(description);
  const definition = {
    description: complete
      ? [text, ...(notes.length > 0 ? [notes.join(" ")] : [])].join("\n\n")
      : [/[.!?]$/.test(text) ? text : `${text}.`, ...notes].join(" "),
    inputSchema,
  };
  if (cached && args) definitions.set(args, cached.set(quality.level, definition));
  return definition;
}

// Returns the schema of one parameter that was asked for by name, so never hidden.
export function parameterSchemaOf(tool: string, { name, schema }: Parameter, level: Level): JsonSchema {
  const shown = parameterLevel(tool, name, { level });
  return showParameter(schema, shown);
}

// Says which argument names the tool does not have; undefined when it has them all.
// Takes the arguments as the generated code does.
export function unknownArguments(entry: CatalogEntry, args: unknown): string | undefined {
  const schema = inputOf(entry)?.generated;
  const parameters = parametersOf(entry);
  const unknown = new Set<string>();
  const check = (value: unknown, objects: JsonSchema[]) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return;
    if (objects.some((o) => o["additionalProperties"])) return;
    const known = new Set(objects.flatMap((o) => propertiesOf(o).map(([name]) => name)));
    for (const name of Object.keys(value)) if (!known.has(name)) unknown.add(name);
  };
  check(args, [schema ?? {}]);
  for (const [name, property] of propertiesOf(schema)) {
    const value = (args as JsonSchema | null | undefined)?.[name];
    const objects = wrappedObjects(property).map(({ object }) => object);
    if (objects.length === 0) continue;
    for (const item of Array.isArray(value) ? value : [value]) check(item, objects);
  }
  if (unknown.size === 0) return undefined;

  const names = [...unknown].map((name) => {
    const path = parameters.find((p) => p.name === name)?.path;
    if (!path) return name;
    return path === name ? `${name} (it goes at the top level)` : `${name} (it goes in ${path})`;
  });
  const valid = [...new Set(parameters.map((p) => p.name))];
  return `Unknown parameters: ${names.join(", ")}. Valid parameters: ${valid.join(", ") || "none"}`;
}

type Validate = StandardSchemaWithJSON["~standard"]["validate"];

// Checks the arguments of a call, flat or wrapped, and returns them as the generated code takes them.
export async function validateArguments(
  entry: CatalogEntry,
  value: unknown,
  validate: Validate,
  // Refuses names the tool does not have, which are dropped otherwise.
  strict: boolean,
): Promise<Awaited<ReturnType<Validate>>> {
  const { args, problem } = nestArguments(entry, value);
  const message = problem ?? (strict ? unknownArguments(entry, args) : undefined);
  if (message) return { issues: [{ message }] };
  const result = await validate(args ?? {});
  return result.issues
    ? {
      issues: result.issues.map((issue) => ({
        ...issue,
        path: flatPath(entry, (issue.path ?? []) as PropertyKey[]),
      })),
    }
    : result;
}

// Returns the description of a shortened listed tool.
export function listedDescription(description: string, quality: Quality, describeWith: string): string {
  return `${description}${hasDescription(quality) ? "\n\n" : " "}Full parameters: ${describeWith}.`;
}

type RegisteredTool = {
  inputSchema?: StandardSchemaWithJSON;
  update: (updates: { description: string; paramsSchema?: StandardSchemaWithJSON }) => void;
};

// Shows the listed tools flat and at their quality. Calls are still checked against the full schema.
export function showListedTools(
  server: McpServer,
  entries: CatalogEntry[],
  qualities: Record<string, ToolQuality> | undefined,
  // The tool and action that return the full definition.
  describeWith: string,
): void {
  // The server keeps its registered tools in a private field.
  const registered = (server as unknown as {
    _registeredTools: Record<string, RegisteredTool>;
  })._registeredTools;
  for (const entry of entries) {
    const quality = qualities?.[entry.def.name];
    const tool = registered[entry.def.name];
    const input = inputOf(entry);
    if (!tool || (!quality && input?.flat === input?.generated)) continue;
    const { description, inputSchema } = definitionOf(entry, quality ?? FULL);
    const full = tool.inputSchema?.["~standard"];
    tool.update({
      description: quality ? listedDescription(description, quality.level, describeWith) : description,
      ...(full && inputSchema
        ? {
          paramsSchema: {
            "~standard": {
              ...full,
              // A model that sees a shortened tool can guess a name; a dropped guess would go unnoticed.
              validate: (value: unknown) =>
                validateArguments(entry, value, full.validate, quality !== undefined),
              jsonSchema: { ...full.jsonSchema, input: () => inputSchema },
            },
          },
        }
        : {}),
    });
  }
}
