/// <reference types="bun-types" />
/*
 * Writes the output schema of every generated tool that returns JSON.
 * Usage: bun scripts/output-schemas.mts [--report]
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as z from "zod";

const ROOT = resolve(import.meta.dir, "..");
const TOOLS_DIR = join(ROOT, "src/mcp-server/tools");
const MODELS_DIR = join(ROOT, "src/models");
const OUT_FILE = join(ROOT, "src/mcp-server/selection/output-schemas.gen.ts");

// Names of the response models that describe a failed call.
const ERROR_MODEL = /Error|Unauthorized|Forbidden|NotFound|BadRequest|RateLimited/;

// Custom tools that return the response of a generated operation.
const CUSTOM_TOOLS: Record<string, string> = {
  "transform-asset": "explicitassetop.ts",
};

type JsonSchema = Record<string, unknown>;
type Skipped = { tool: string; reason: string };

// Maps each exported model schema to its export name.
async function modelNames(files: string[]): Promise<Map<unknown, string>> {
  const names = new Map<unknown, string>();
  for (const file of files) {
    const module = await import(join(MODELS_DIR, file));
    for (const [name, schema] of Object.entries(module)) {
      if (name.endsWith("$zodSchema") && !names.has(schema)) {
        names.set(schema, name.replace("$zodSchema", ""));
      }
    }
  }
  return names;
}

// Finds the operation model file of a tool from the name of its function.
function operationFile(func: string, opFiles: string[]): string | undefined {
  const lower = func.toLowerCase();
  return opFiles
    .filter((file) => lower.endsWith(file.replace(/op\.ts$/, "")))
    .sort((a, b) => b.length - a.length)[0];
}

// Returns the members of a response model that describe a successful call.
function successMembers(
  response: z.ZodType,
  names: Map<unknown, string>,
): z.ZodType[] {
  const def = response._zod.def as { type: string; options?: z.ZodType[] };
  const members = def.type === "union" ? def.options ?? [] : [response];
  return members.filter((m) => !ERROR_MODEL.test(names.get(m) ?? ""));
}

// Tells whether a response member is a file body, which the API sends as bytes.
function isFileBody(member: z.ZodType): boolean {
  const def = member._zod.def as { type: string; in?: z.ZodType };
  return def.type === "pipe" && def.in?._zod.def.type === "string";
}

// Converts a success member to the JSON Schema of what the API sends.
function wireSchema(member: z.ZodType): JsonSchema {
  const schema = compact(
    z.toJSONSchema(member, { io: "input" }),
  ) as JsonSchema;
  delete schema["$schema"];
  return stampObject(schema);
}

// Marks a schema that only allows JSON objects as an object, when its root has no type.
function stampObject(schema: JsonSchema): JsonSchema {
  if (schema["type"] !== undefined || !isObjectSchema(schema)) return schema;
  return { type: "object", ...schema };
}

const MAX_INT = Number.MAX_SAFE_INTEGER;

// Drops the keywords that restate a format or a default bound.
function compact(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(compact);
  if (node === null || typeof node !== "object") return node;
  const schema = node as JsonSchema;
  const kept = Object.entries(schema).filter(([key, value]) => {
    if (key === "pattern") return schema["format"] === undefined;
    if (key === "minimum") return value !== -MAX_INT;
    if (key === "maximum") return value !== MAX_INT;
    if (key === "propertyNames") return JSON.stringify(value) !== '{"type":"string"}';
    return true;
  });
  return openEnum(
    Object.fromEntries(kept.map(([key, value]) => [key, compact(value)])),
  );
}

// Lets a string enum also accept values the API adds later.
function openEnum(schema: JsonSchema): JsonSchema {
  if (schema["type"] !== "string" || !Array.isArray(schema["enum"])) {
    return schema;
  }
  const { type, enum: values, ...rest } = schema;
  return { ...rest, anyOf: [{ type, enum: values }, { type }] };
}

// Tells whether a schema only allows JSON objects.
function isObjectSchema(schema: JsonSchema): boolean {
  if (schema["type"] === "object") return true;
  const parts = (schema["anyOf"] ?? schema["allOf"]) as JsonSchema[] | undefined;
  return Array.isArray(parts) && parts.length > 0 && parts.every(isObjectSchema);
}

async function main() {
  const modelFiles = (await readdir(MODELS_DIR)).filter((f) => f.endsWith(".ts"));
  const opFiles = modelFiles.filter((f) => f.endsWith("op.ts"));
  const names = await modelNames(modelFiles);

  const schemas: Record<string, JsonSchema> = {};
  const skipped: Skipped[] = [];

  const operations: [tool: string, opFile: string][] = [];
  for (const file of (await readdir(TOOLS_DIR)).sort()) {
    const source = await readFile(join(TOOLS_DIR, file), "utf8");
    const tool = /name: "([^"]+)"/.exec(source)?.[1];
    const func = /from "\.\.\/\.\.\/funcs\/(\w+)\.js"/.exec(source)?.[1];
    if (!tool || !func) throw new Error(`${file}: no tool name or function`);

    const opFile = operationFile(func, opFiles);
    if (!opFile) throw new Error(`${tool}: no operation model for ${func}`);
    operations.push([tool, opFile]);
  }
  operations.push(...Object.entries(CUSTOM_TOOLS));

  for (const [tool, opFile] of operations) {
    const module = await import(join(MODELS_DIR, opFile));
    const responses = Object.keys(module).filter((k) =>
      k.endsWith("Response$zodSchema")
    );
    if (responses.length !== 1) {
      throw new Error(`${tool}: ${responses.length} response models in ${opFile}`);
    }

    const members = successMembers(module[responses[0]!], names);
    if (members.length === 0) throw new Error(`${tool}: no success response`);
    if (members.some(isFileBody)) {
      skipped.push({ tool, reason: "a success response is a file" });
      continue;
    }
    const converted = members.map(wireSchema);
    schemas[tool] = converted.length === 1
      ? converted[0]!
      : stampObject({ anyOf: converted });
  }

  // One line per tool keeps the file and its diffs small.
  const body = `{\n${
    Object.entries(schemas)
      .map(([tool, s]) => `  ${JSON.stringify(tool)}: ${JSON.stringify(s)},`)
      .join("\n")
  }\n}`;
  if (process.argv.includes("--report")) {
    const sizes = Object.entries(schemas)
      .map(([tool, s]) => [tool, JSON.stringify(s).length] as const)
      .sort((a, b) => b[1] - a[1]);
    const total = sizes.reduce((sum, [, n]) => sum + n, 0);
    console.log(`tools with a schema: ${sizes.length}, total chars: ${total}`);
    console.log("largest:", sizes.slice(0, 10).map(([t, n]) => `${t} ${n}`).join(", "));
    if (process.argv.includes("--json")) console.log(JSON.stringify(Object.fromEntries(sizes)));
    console.log("skipped:", skipped.map((s) => `${s.tool} (${s.reason})`).join(", ") || "-");
    return;
  }

  await writeFile(
    OUT_FILE,
    `/*\n * Output schemas of the generated tools. Written by scripts/output-schemas.mts. DO NOT EDIT.\n */\n\n`
      + `export type OutputJsonSchema = { [key: string]: unknown };\n\n`
      + `export const OUTPUT_SCHEMAS: Record<string, OutputJsonSchema> = ${body};\n`,
  );
  console.log(`Wrote ${Object.keys(schemas).length} output schemas, skipped ${skipped.length}`);
}

await main();
