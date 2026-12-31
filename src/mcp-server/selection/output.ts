/*
 * Output schemas and structured results for the listed tools.
 */

import {
  type CallToolResult,
  fromJsonSchema,
  type McpServer,
  type StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import type { ConsoleLogger } from "../console-logger.js";
import type { AnyToolDefinition } from "./catalog.js";
import { isListTool } from "./format.js";
import {
  OUTPUT_SCHEMAS,
  type OutputJsonSchema,
} from "./output-schemas.gen.js";
import type { Format } from "./selection.js";

type ToolFunction = (
  ...args: unknown[]
) => CallToolResult | Promise<CallToolResult>;

type RegisteredTool = {
  update: (updates: { outputSchema: StandardSchemaWithJSON }) => void;
};

// Output schemas of the tools that are not generated.
const CUSTOM_OUTPUT_SCHEMAS: Record<string, OutputJsonSchema> = {
  "sign-upload": {
    type: "array",
    description: "One signed credential object per input entry, in the same order.",
    items: {
      type: "object",
      properties: {
        upload_params: {
          type: "object",
          description: "Form fields to send as they are, including the timestamp.",
          additionalProperties: { type: "string" },
        },
        api_key: { type: "string" },
        signature: { type: "string" },
        base_url: { type: "string", description: "Address of the API to upload to." },
        host: { type: "string", description: "Upload API hostname." },
        cloud_name: { type: "string" },
      },
      required: ["upload_params", "api_key", "signature", "host", "cloud_name"],
    },
  },
};

// Returns the output schema of a tool, if it has one.
export function outputSchemaOf(name: string): OutputJsonSchema | undefined {
  if (Object.hasOwn(CUSTOM_OUTPUT_SCHEMAS, name)) {
    return CUSTOM_OUTPUT_SCHEMAS[name];
  }
  return Object.hasOwn(OUTPUT_SCHEMAS, name) ? OUTPUT_SCHEMAS[name] : undefined;
}

// Tells whether the tool declares an output schema under the format.
export function hasOutputSchema(name: string, format: Format): boolean {
  if (outputSchemaOf(name) === undefined) return false;
  // A list tool can answer in CSV unless the format is JSON.
  return format === "json" || !isListTool(name);
}

// Returns the tool with its JSON result also given as structured content.
export function withStructuredContent<D extends AnyToolDefinition>(
  def: D,
  format: Format,
  logger: ConsoleLogger,
): D {
  if (!hasOutputSchema(def.name, format)) return def;
  const run = def.tool as ToolFunction;
  const tool: ToolFunction = async (...args) =>
    structuredResult(await run(...args), def.name, logger);
  return { ...def, tool };
}

// Adds the JSON value of a text result as its structured content.
export function structuredResult(
  result: CallToolResult,
  name: string,
  logger: ConsoleLogger,
): CallToolResult {
  if (result.isError || result.structuredContent !== undefined) return result;
  const [item] = result.content;
  const text = result.content.length === 1 && item?.type === "text"
    ? item.text
    : undefined;
  try {
    if (text === undefined) throw new Error("no single text result");
    return { ...result, structuredContent: JSON.parse(text) as unknown };
  } catch {
    // A result that is not JSON is given as its text.
    logger.warning("Tool result is not JSON", { tool: name });
    return { ...result, structuredContent: text ?? null };
  }
}

// Builds a schema that reports a result that does not match and still accepts it.
export function lenientSchema(
  name: string,
  logger: ConsoleLogger,
): StandardSchemaWithJSON {
  const strict = fromJsonSchema(outputSchemaOf(name) ?? {});
  return {
    "~standard": {
      ...strict["~standard"],
      validate: async (value: unknown) => {
        const checked = await strict["~standard"].validate(value);
        if (checked.issues) {
          logger.warning("Tool result does not match its output schema", {
            tool: name,
            issues: checked.issues.slice(0, 5).map((i) => i.message),
          });
        }
        return { value };
      },
    },
  };
}

// Declares the output schema of every listed tool that has one.
export function declareOutputSchemas(
  server: McpServer,
  format: Format,
  logger: ConsoleLogger,
): void {
  // The server keeps its registered tools in a private field.
  const registered = (server as unknown as {
    _registeredTools: Record<string, RegisteredTool>;
  })._registeredTools;
  for (const [name, tool] of Object.entries(registered)) {
    if (hasOutputSchema(name, format)) {
      tool.update({ outputSchema: lenientSchema(name, logger) });
    }
  }
}
