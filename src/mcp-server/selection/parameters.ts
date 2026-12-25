/*
 * The parameters of a tool, read from its input schema.
 */

import { mcpInputSchema } from "../shared.js";
import type { CatalogEntry } from "./catalog.js";
import { normalize } from "./names.js";

export type JsonSchema = Record<string, unknown>;

export type Parameter = {
  name: string;
  // Where the parameter goes in the arguments, for example "eager" or "uploads[].eager".
  path: string;
  // The argument of the generated code that holds it, for example "upload_request".
  wrapper?: string;
  schema: JsonSchema;
};

// The request body of a tool, which the generated code takes as one argument.
type Body = {
  wrapper: string;
  required: boolean;
  // The body, or each alternative of it.
  objects: JsonSchema[];
  // The parameters shown outside the wrapper.
  moved: Set<string>;
};

type ToolInput = {
  // The schema the generated code takes.
  generated: JsonSchema;
  // The schema the model sees: the parameters of the body next to the others.
  flat: JsonSchema;
  body?: Body | undefined;
};

// Inputs by the arguments they are built from; every request reads the same definitions.
const inputs = new WeakMap<object, ToolInput>();

// Returns the input of a tool, built once, or null when it takes no arguments. Do not change it.
export function inputOf(entry: CatalogEntry): ToolInput | null {
  const { args } = entry.def;
  if (!args) return null;
  let input = inputs.get(args);
  if (!input) {
    const generated = mcpInputSchema(args)["~standard"].jsonSchema.input({ target: "draft-2020-12" });
    const body = bodyOf(generated);
    input = { generated, flat: flatten(generated, body), body };
    inputs.set(args, input);
  }
  return input;
}

// Returns the input schema the model sees, or null when the tool takes no arguments.
export function inputSchemaOf(entry: CatalogEntry): JsonSchema | null {
  return inputOf(entry)?.flat ?? null;
}

export function propertiesOf(schema: unknown): [string, JsonSchema][] {
  const properties = (schema as JsonSchema | null | undefined)?.["properties"];
  return Object.entries((properties ?? {}) as Record<string, JsonSchema>);
}

// Returns the objects a wrapper holds: itself, the items of a list, or each alternative.
export function wrappedObjects(schema: JsonSchema): { suffix: string; object: JsonSchema }[] {
  if (propertiesOf(schema).length > 0) return [{ suffix: "", object: schema }];
  const items = schema["items"] as JsonSchema | undefined;
  if (propertiesOf(items).length > 0) return [{ suffix: "[]", object: items! }];
  const alternatives = (schema["anyOf"] ?? []) as JsonSchema[];
  return alternatives.every((a) => propertiesOf(a).length > 0)
    ? alternatives.map((object) => ({ suffix: "", object }))
    : [];
}

// True for a request body that takes nothing.
function isEmptyObject(schema: JsonSchema): boolean {
  return "properties" in schema && propertiesOf(schema).length === 0
    && !schema["additionalProperties"];
}

const requiredOf = (schema: JsonSchema) => (schema["required"] ?? []) as string[];

// Finds the request body: the only argument that is an object of known parameters.
function bodyOf(schema: JsonSchema): Body | undefined {
  const properties = propertiesOf(schema);
  const candidates = properties.flatMap(([wrapper, property]) => {
    const wrapped = wrappedObjects(property);
    const isBody = wrapped.length > 0
      && wrapped.every(({ suffix, object }) => !suffix && !object["additionalProperties"]);
    return isBody ? [{ wrapper, objects: wrapped.map(({ object }) => object) }] : [];
  });
  const [body] = candidates;
  if (!body || candidates.length > 1) return undefined;
  const names = body.objects.flatMap((object) => propertiesOf(object).map(([name]) => name));
  // A name the tool already uses outside the body stays in the wrapper.
  const taken = new Set(properties.map(([name]) => name));
  return {
    ...body,
    required: requiredOf(schema).includes(body.wrapper),
    moved: new Set(names.filter((name) => !taken.has(name))),
  };
}

// Returns the schema with the parameters of the body next to the others.
function flatten(schema: JsonSchema, body: Body | undefined): JsonSchema {
  const properties = propertiesOf(schema);
  const required = requiredOf(schema);
  const shown: [string, JsonSchema][] = [];
  const shownRequired: string[] = [];
  let description: unknown;
  for (const [name, property] of properties) {
    if (name !== body?.wrapper) {
      // A body that takes nothing is not shown.
      if (isEmptyObject(property) && !required.includes(name)) continue;
      shown.push([name, property]);
      if (required.includes(name)) shownRequired.push(name);
      continue;
    }
    description = property["description"];
    // Alternatives share some parameters; only the ones they all need are mandatory.
    const inner = new Map<string, JsonSchema>();
    for (const [n, innerSchema] of body.objects.flatMap(propertiesOf)) {
      if (!inner.has(n)) inner.set(n, innerSchema);
    }
    const innerRequired = body.required
      ? requiredOf(body.objects[0]!).filter((n) => body.objects.every((o) => requiredOf(o).includes(n)))
      : [];
    const moved = [...inner].filter(([n]) => body.moved.has(n));
    const kept = [...inner].filter(([n]) => !body.moved.has(n));
    shown.push(...moved);
    shownRequired.push(...innerRequired.filter((n) => body.moved.has(n)));
    if (kept.length > 0) {
      const keptRequired = innerRequired.filter((n) => !body.moved.has(n));
      shown.push([name, {
        type: "object",
        properties: Object.fromEntries(kept),
        ...(keptRequired.length > 0 ? { required: keptRequired } : {}),
      }]);
      if (keptRequired.length > 0) shownRequired.push(name);
    }
  }
  if (!body && shown.length === properties.length) return schema;
  const { required: _required, ...rest } = schema;
  return {
    ...rest,
    ...(description ? { description } : {}),
    properties: Object.fromEntries(shown),
    ...(shownRequired.length > 0 ? { required: shownRequired } : {}),
  };
}

// Returns the parameters that exclude each other, when the body has alternatives.
export function choicesOf(entry: CatalogEntry): string[][] {
  const objects = inputOf(entry)?.body?.objects ?? [];
  if (objects.length < 2) return [];
  const own = objects.map((object) =>
    requiredOf(object).filter((name) => !objects.every((o) => requiredOf(o).includes(name)))
  );
  return own.every((names) => names.length > 0) ? own : [];
}

// Says which parameters exclude each other.
export function choiceOf(entry: CatalogEntry): string | undefined {
  const choices = choicesOf(entry);
  return choices.length > 0
    ? `Give exactly one of: ${choices.map((names) => names.join(" with ")).join(", ")}.`
    : undefined;
}

const isObject = (value: unknown): value is JsonSchema =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// Puts the flat parameters of a call into the wrapper the generated code takes.
// Wrapped calls are returned as they are.
export function nestArguments(
  entry: CatalogEntry,
  args: unknown,
): { args: unknown; problem?: string | undefined } {
  const body = inputOf(entry)?.body;
  const given = args ?? {};
  if (!body || !isObject(given)) return { args };
  const { wrapper, objects, moved } = body;
  const flat = Object.entries(given).filter(([name]) => moved.has(name));
  const wrapped = given[wrapper];
  if (flat.length === 0 && (wrapped !== undefined || !body.required)) return { args };
  // A wrapper that is not an object is left to the validation.
  if (wrapped !== undefined && !isObject(wrapped)) return { args };

  const twice = flat.filter(([name, value]) =>
    wrapped && name in wrapped && JSON.stringify(wrapped[name]) !== JSON.stringify(value)
  );
  if (twice.length > 0) {
    const names = twice.map(([name]) => name).join(", ");
    return { args, problem: `Different values for ${names}: once at the top level and once in ${wrapper}. Give each once` };
  }
  const nested: JsonSchema = { ...wrapped, ...Object.fromEntries(flat) };
  const names = Object.keys(nested);
  const fits = objects.some((object) => {
    const known = propertiesOf(object).map(([name]) => name);
    return requiredOf(object).every((name) => names.includes(name)) && names.every((name) => known.includes(name));
  });
  const others = Object.entries(given).filter(([name]) => !moved.has(name) && name !== wrapper);
  return {
    args: { ...Object.fromEntries(others), [wrapper]: nested },
    problem: fits ? undefined : choiceOf(entry),
  };
}

// Returns the path of a problem as the model sees the parameter.
export function flatPath(entry: CatalogEntry, path: readonly PropertyKey[]): readonly PropertyKey[] {
  const body = inputOf(entry)?.body;
  return body && path[0] === body.wrapper && body.moved.has(String(path[1])) ? path.slice(1) : path;
}

// Lists the parameters of a tool, with the wrapper of the request body opened.
export function parametersOf(entry: CatalogEntry): Parameter[] {
  const input = inputOf(entry);
  const found = new Map<string, Parameter>();
  const add = (parameter: Parameter) => {
    // Alternatives repeat the parameters they share.
    if (!found.has(parameter.path)) found.set(parameter.path, parameter);
  };
  for (const [name, schema] of propertiesOf(input?.generated)) {
    const wrapped = wrappedObjects(schema);
    if (wrapped.length === 0 && !isEmptyObject(schema)) add({ name, path: name, schema });
    for (const { suffix, object } of wrapped) {
      for (const [inner, innerSchema] of propertiesOf(object)) {
        const flat = input?.body?.wrapper === name && input.body.moved.has(inner);
        add({
          name: inner,
          path: flat ? inner : `${name}${suffix}.${inner}`,
          wrapper: `${name}${suffix}`,
          schema: innerSchema,
        });
      }
    }
  }
  return [...found.values()];
}

// Finds a parameter by its name or its path, with or without the wrapper; a name can match in two places.
// The name of a wrapper finds everything in it.
export function findParameters(parameters: Parameter[], name: string): Parameter[] {
  const wanted = normalize(name);
  return parameters.filter((p) =>
    [
      p.name,
      p.path,
      ...(p.wrapper ? [p.wrapper, p.wrapper.replace("[]", ""), `${p.wrapper}.${p.name}`] : []),
    ].some((known) => normalize(known) === wanted)
  );
}
