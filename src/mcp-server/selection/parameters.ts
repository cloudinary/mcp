/*
 * The parameters of a tool, read from its input schema.
 */

import { normalize } from "./names.js";

export type JsonSchema = Record<string, unknown>;

export type Parameter = {
  name: string;
  // Where the parameter goes in the arguments, for example "upload_request.eager" or "uploads[].eager".
  path: string;
  schema: JsonSchema;
};

function propertiesOf(schema: unknown): [string, JsonSchema][] {
  const properties = (schema as JsonSchema | null | undefined)?.["properties"];
  return Object.entries((properties ?? {}) as Record<string, JsonSchema>);
}

// Returns the objects a wrapper holds: itself, the items of a list, or each alternative.
function wrappedObjects(schema: JsonSchema): { suffix: string; object: JsonSchema }[] {
  if (propertiesOf(schema).length > 0) return [{ suffix: "", object: schema }];
  const items = schema["items"] as JsonSchema | undefined;
  if (propertiesOf(items).length > 0) return [{ suffix: "[]", object: items! }];
  const alternatives = (schema["anyOf"] ?? []) as JsonSchema[];
  return alternatives.every((a) => propertiesOf(a).length > 0)
    ? alternatives.map((object) => ({ suffix: "", object }))
    : [];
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
    if (wrapped.length === 0) add({ name, path: name, schema });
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
