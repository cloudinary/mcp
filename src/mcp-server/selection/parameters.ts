/*
 * The parameters of a tool, read from its input schema.
 */

import { mcpInputSchema } from "../shared.js";
import type { CatalogEntry } from "./catalog.js";
import { normalize } from "./names.js";

export type JsonSchema = Record<string, unknown>;

export type Parameter = {
  name: string;
  // Where the parameter goes in the arguments, for example "upload_request.eager" or "uploads[].eager".
  path: string;
  schema: JsonSchema;
};

// Input schemas by the arguments they are built from; every request reads the same definitions.
const inputSchemas = new WeakMap<object, JsonSchema>();

// Returns the input schema of a tool, built once, or null when it takes no arguments. Do not change it.
export function inputSchemaOf(entry: CatalogEntry): JsonSchema | null {
  const { args } = entry.def;
  if (!args) return null;
  let schema = inputSchemas.get(args);
  if (!schema) {
    schema = mcpInputSchema(args)["~standard"].jsonSchema.input({ target: "draft-2020-12" });
    inputSchemas.set(args, schema);
  }
  return schema;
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

// Lists the parameters of an input schema, with the wrapper of the request body opened.
export function parametersOf(inputSchema: unknown): Parameter[] {
  const found = new Map<string, Parameter>();
  const add = (parameter: Parameter) => {
    // Alternatives repeat the parameters they share.
    if (!found.has(parameter.path)) found.set(parameter.path, parameter);
  };
  for (const [name, schema] of propertiesOf(inputSchema)) {
    const wrapped = wrappedObjects(schema);
    if (wrapped.length === 0 && !isEmptyObject(schema)) add({ name, path: name, schema });
    for (const { suffix, object } of wrapped) {
      for (const [inner, innerSchema] of propertiesOf(object)) {
        add({ name: inner, path: `${name}${suffix}.${inner}`, schema: innerSchema });
      }
    }
  }
  return [...found.values()];
}

// Finds a parameter by its name or its path; a name can match in two places.
export function findParameters(parameters: Parameter[], name: string): Parameter[] {
  const wanted = normalize(name);
  return parameters.filter((p) =>
    normalize(p.name) === wanted || normalize(p.path) === wanted
  );
}
