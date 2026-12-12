/*
 * CSV output for the tools that return a list.
 */

import type { CallToolResult } from "@modelcontextprotocol/server";
import type { AnyToolDefinition } from "./catalog.js";
import type { Format } from "./selection.js";

// With the auto format, CSV is used only for a result at least this large...
const AUTO_MIN_CHARS = 2000;
const AUTO_MIN_ROWS = 5;
// ...and only when the CSV is at most this share of the JSON.
const AUTO_MAX_RATIO = 0.7;

const LIST_TOOL = /^(list|search)-/;

type Table = {
  // Name of the property that holds the rows; undefined when the result is an array.
  name: string | undefined;
  rows: unknown[];
  // Everything in the result besides the rows.
  rest: Record<string, unknown>;
};

type ToolFunction = (
  ...args: unknown[]
) => CallToolResult | Promise<CallToolResult>;

// Tells whether the tool returns a list that can be given as CSV.
export function isListTool(name: string): boolean {
  return LIST_TOOL.test(name);
}

// Returns the tool with its result converted to the format, when the tool returns a list.
export function withFormat<D extends AnyToolDefinition>(
  def: D,
  format: Format,
): D {
  if (format === "json" || !isListTool(def.name)) return def;
  const run = def.tool as ToolFunction;
  const tool: ToolFunction = async (...args) =>
    formatResult(await run(...args), format);
  return { ...def, tool };
}

// Converts a JSON text result to CSV; any other result is returned as it is.
export function formatResult(
  result: CallToolResult,
  format: Format,
): CallToolResult {
  const [item] = result.content;
  if (
    format === "json" || result.isError || result.content.length !== 1
    || item?.type !== "text"
  ) {
    return result;
  }

  const table = findTable(parseJson(item.text));
  if (!table) return result;

  const csv = toCsv(table);
  const worthIt = item.text.length >= AUTO_MIN_CHARS
    && table.rows.length >= AUTO_MIN_ROWS
    && csv.length <= item.text.length * AUTO_MAX_RATIO;
  if (format === "auto" && !worthIt) return result;

  return { ...result, content: [{ type: "text", text: csv }] };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Finds the rows of a result: the result itself, or its longest array property.
function findTable(value: unknown): Table | undefined {
  if (Array.isArray(value)) return { name: undefined, rows: value, rest: {} };
  if (!isRecord(value)) return undefined;

  let name: string | undefined;
  let rows: unknown[] | undefined;
  for (const [key, property] of Object.entries(value)) {
    if (Array.isArray(property) && property.length > (rows?.length ?? -1)) {
      name = key;
      rows = property;
    }
  }
  if (name === undefined || rows === undefined) return undefined;

  const rest = { ...value };
  delete rest[name];
  return { name, rows, rest };
}

// Writes the rest of the result as "# key: value" lines, then the header and the rows.
function toCsv({ name, rows, rest }: Table): string {
  const records = rows.map((row) => flatten(isRecord(row) ? row : { value: row }));
  const columns = [...new Set(records.flatMap((r) => Object.keys(r)))];

  const lines = Object.entries(rest).map(([key, value]) =>
    `# ${key}: ${cellText(value)}`
  );
  lines.push(`# ${name ?? "rows"}: ${rows.length} rows`);
  if (columns.length > 0) {
    lines.push(columns.map(escapeCell).join(","));
    for (const record of records) {
      lines.push(columns.map((c) => escapeCell(record[c] ?? "")).join(","));
    }
  }
  return lines.join("\n");
}

// Flattens nested objects into dotted column names.
function flatten(
  row: Record<string, unknown>,
  prefix = "",
  out: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(row)) {
    if (isRecord(value)) flatten(value, `${prefix}${key}.`, out);
    else out[prefix + key] = cellText(value);
  }
  return out;
}

// Writes a value as text: arrays joined with ";", objects as JSON.
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(cellText).join(";");
  return isRecord(value) ? JSON.stringify(value) : String(value);
}

function escapeCell(text: string): string {
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
