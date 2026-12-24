/*
 * Dynamic mode: tools are found, described and executed through a few fixed tools.
 */

import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { CloudinaryCore } from "../../core.js";
import {
  mcpInputSchema,
  type MCPServerContext,
  mcpServerContext,
} from "../shared.js";
import type { CatalogEntry, Tier } from "./catalog.js";
import { normalize } from "./names.js";
import { findParameters, type JsonSchema, parametersOf } from "./parameters.js";
import type { DynamicLevel, InlineSchemas } from "./selection.js";

export type DynamicOptions = {
  level: DynamicLevel;
  // How many of the best search hits carry their input schema; none when absent.
  inlineSchemas?: InlineSchemas | undefined;
  // The app resource of an executor, when it can run a tool with an app.
  appUriOf?: (executor: string) => string | undefined;
  // Tools the executors run that search and describe leave out.
  hidden?: CatalogEntry[];
};

const SEARCH_TOOL = "search_tools";
const DESCRIBE_TOOL = "describe_tool";
// The one executor of level 3.
const EXECUTE_TOOL = "execute";
// The one tool of level 1.
const SINGLE_TOOL = "cloudinary";

// Actions of the level 1 tool that only read the catalog.
const PUBLIC_ACTIONS = ["search", "describe"];

// Whether a call to a dynamic tool only reads the catalog and needs no credentials.
export function isPublicDynamicCall(name: string, args: unknown): boolean {
  if (name === SEARCH_TOOL || name === DESCRIBE_TOOL) return true;
  if (name !== SINGLE_TOOL) return false;
  const action = (args as { action?: unknown } | null | undefined)?.action;
  return typeof action === "string" && PUBLIC_ACTIONS.includes(action);
}

const TIERS: Tier[] = ["read", "write", "destructive"];

const TIER_EXECUTORS: Record<Tier, string> = {
  read: "execute_read",
  write: "execute_write",
  destructive: "execute_destructive",
};

const TIER_EXECUTOR_DESCRIPTIONS: Record<Tier, string> = {
  read: "Execute a read-only tool by name. Refuses any tool that is not read-only.",
  write:
    "Execute a tool that creates or changes data, by name. Refuses read-only and destructive tools.",
  destructive:
    "Execute a tool that deletes or overwrites data, by name. Refuses any other tool.",
};

const SEARCH_DESCRIPTION =
  "List the available tools. Optionally filter by search terms matched against tool name, module and the first line of the description. Best matches come first.";
const DESCRIBE_DESCRIPTION =
  "Get the full description and input schema of one or more tools, or only the parameters you name. Call this before executing a tool for the first time.";

const searchTerms = z.array(z.string()).optional().describe(
  "Case-insensitive substrings. A tool is returned if any term matches. Omit to list every tool.",
);
const describedTools = z.array(z.object({
  name: z.string().describe("The name of the tool"),
  parameters: z.array(z.string()).optional().describe(
    "Return only these parameters. Omit for the whole definition.",
  ),
})).describe("The tools to describe");
const toolName = z.string().describe("The name of the tool to execute");
const toolArguments = z.looseObject({}).optional().describe(
  "Arguments for the tool as a JSON object, matching the schema returned for the tool.",
);

// Says which search results carry their input schema.
function inlineNote(inlineSchemas: InlineSchemas | undefined): string {
  if (inlineSchemas === undefined) return "";
  const which = inlineSchemas === "all"
    ? "All results"
    : inlineSchemas === 1
    ? "The first result"
    : `The first ${inlineSchemas} results`;
  return ` ${which} of a search with terms include${inlineSchemas === 1 ? "s" : ""} the input schema.`;
}

// Returns the prefix for the server instructions when dynamic tools are served.
export function dynamicInstructions(
  level: DynamicLevel,
  hasNamedTools: boolean,
): string {
  const intro = hasNamedTools
    ? "Some tools on this server are listed directly. More are available through"
    : "Tools on this server are not listed directly. They are available through";
  const outro = hasNamedTools
    ? "A tool named below that is not listed directly is called this way."
    : "Every tool named below is called this way.";

  if (level === 1) {
    return `${intro} the ${SINGLE_TOOL} tool:
1. Call it with action "search" to find a tool.
2. Call it with action "describe" for the tool's full description and input schema.
3. Call it with action "execute", the tool name and arguments.
${outro}`;
  }

  const executor = level === 3
    ? `Call ${EXECUTE_TOOL}`
    : `Call that executor (${Object.values(TIER_EXECUTORS).join(", ")})`;
  return `${intro} ${SEARCH_TOOL}:
1. Call ${SEARCH_TOOL} to find a tool. Each result names the executor to use.
2. Call ${DESCRIBE_TOOL} for its full description and input schema.
3. ${executor} with the tool name and arguments.
${outro}`;
}

function textResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

function errorResult(text: string): CallToolResult {
  return { ...textResult(text), isError: true };
}

// Runs a selected tool after validating its arguments.
async function executeTool(
  selected: Map<string, CatalogEntry>,
  name: string,
  args: unknown,
  getSDK: () => CloudinaryCore,
  ctx: MCPServerContext,
): Promise<CallToolResult> {
  const def = selected.get(name)?.def;
  if (!def) {
    return errorResult(
      `Unknown tool: ${name}. Search the tools to list the available ones.`,
    );
  }

  try {
    if (!def.args) {
      return await def.tool(getSDK(), ctx);
    }
    const parsed = await z.object(def.args).safeParseAsync(args ?? {});
    if (!parsed.success) {
      return errorResult(
        `Invalid input for tool ${name}:\n<issues>\n${
          z.prettifyError(parsed.error)
        }\n</issues>`,
      );
    }
    return await def.tool(getSDK(), parsed.data, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return errorResult(`Error executing tool ${name}: ${message}`);
  }
}

// Runs a selected tool only through the executor of its own tier.
export async function executeTier(
  tier: Tier,
  selected: Map<string, CatalogEntry>,
  name: string,
  args: unknown,
  getSDK: () => CloudinaryCore,
  ctx: MCPServerContext,
): Promise<CallToolResult> {
  const entry = selected.get(name);
  if (entry && entry.tier !== tier) {
    return errorResult(
      `Tool ${name} is ${entry.tier}. Call it with ${
        TIER_EXECUTORS[entry.tier]
      }, not ${TIER_EXECUTORS[tier]}.`,
    );
  }
  return executeTool(selected, name, args, getSDK, ctx);
}

// Returns the first paragraph of a tool description.
export function summary(description: string): string {
  return description.split(/\n\s*\n/)[0]?.trim() ?? "";
}

// Scores a tool against the terms: name and group matches outrank summary matches.
// Names and groups are compared with "_" as "-"; the summary also as typed.
function matchScore(entry: CatalogEntry, terms: string[]): number {
  const name = normalize(entry.def.name);
  const groups = normalize(entry.subModules.join(" "));
  const text = summary(entry.def.description).toLowerCase();
  let score = 0;
  for (const term of terms) {
    const dashed = normalize(term);
    if (name.includes(dashed) || groups.includes(dashed)) score += 2;
    else if (text.includes(term) || text.includes(dashed)) score += 1;
  }
  return score;
}

export function inputSchemaOf(entry: CatalogEntry): unknown {
  return entry.def.args
    ? mcpInputSchema(entry.def.args)["~standard"].jsonSchema
      .input({ target: "draft-2020-12" })
    : null;
}

// Lists the tools matching the terms, best first; every tool when there are no terms.
function searchTools(
  entries: CatalogEntry[],
  terms: string[],
  executorOf: (entry: CatalogEntry) => string,
  inlineSchemas: InlineSchemas | undefined,
): CallToolResult {
  const inlineHits = inlineSchemas === "all" ? Infinity : inlineSchemas ?? 0;
  const wanted = terms.map((term) => term.toLowerCase());
  const found = entries
    .map((entry) => ({ entry, score: matchScore(entry, wanted) }))
    .filter(({ score }) => wanted.length === 0 || score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }, rank) => ({
      name: entry.def.name,
      description: summary(entry.def.description),
      module: entry.subModules[0],
      execute_with: executorOf(entry),
      // A schema is large, so a listing without terms carries none.
      ...(wanted.length > 0 && rank < inlineHits
        ? { input_schema: inputSchemaOf(entry) }
        : {}),
    }));
  return textResult(JSON.stringify(found));
}

type DescribeRequest = { name: string; parameters?: string[] | undefined };

// Merges the requests by tool: the parameters asked for, or undefined for the whole definition.
// Each tool is answered once, so the catalog bounds the response.
function mergeRequests(requests: DescribeRequest[]): Map<string, Set<string> | undefined> {
  const merged = new Map<string, Set<string> | undefined>();
  for (const { name, parameters } of requests) {
    const known = merged.get(name);
    if (!parameters?.length || (merged.has(name) && !known)) merged.set(name, undefined);
    else merged.set(name, new Set([...known ?? [], ...parameters]));
  }
  return merged;
}

// Returns the named parameters of an input schema by path, and the names it does not have.
function pickParameters(inputSchema: unknown, names: Set<string>) {
  const all = parametersOf(inputSchema);
  const found: Record<string, JsonSchema> = {};
  const unknown: string[] = [];
  for (const name of names) {
    const matches = findParameters(all, name);
    if (matches.length === 0) unknown.push(name);
    for (const { path, schema } of matches) found[path] = schema;
  }
  return { found, unknown, valid: [...new Set(all.map((p) => p.name))] };
}

// Returns the definition of the requested tools, or of the parameters named for them.
function describeTools(
  selected: Map<string, CatalogEntry>,
  requests: DescribeRequest[],
  executorOf: (entry: CatalogEntry) => string,
): CallToolResult {
  const described: unknown[] = [];
  const unknownTools: string[] = [];
  const problems: string[] = [];
  for (const [name, parameters] of mergeRequests(requests)) {
    const entry = selected.get(name);
    if (!entry) {
      unknownTools.push(name);
      continue;
    }
    const inputSchema = inputSchemaOf(entry);
    if (!parameters) {
      described.push({
        name,
        description: entry.def.description,
        execute_with: executorOf(entry),
        input_schema: inputSchema,
      });
      continue;
    }
    const { found, unknown, valid } = pickParameters(inputSchema, parameters);
    if (unknown.length > 0) {
      problems.push(
        `Unknown parameters of ${name}: ${unknown.join(", ")}. Valid parameters: ${valid.join(", ") || "none"}`,
      );
    }
    if (Object.keys(found).length > 0) {
      const usesDefs = JSON.stringify(found).includes('"#/$defs/');
      described.push({
        name,
        execute_with: executorOf(entry),
        parameters: found,
        ...(usesDefs ? { $defs: (inputSchema as JsonSchema)["$defs"] } : {}),
      });
    }
  }
  if (unknownTools.length > 0) {
    problems.unshift(`Unknown tools: ${unknownTools.join(", ")}`);
  }
  // Nothing found is an error; otherwise the problems follow what was found.
  return described.length === 0 && problems.length > 0
    ? errorResult(problems.join("\n\n"))
    : textResult([JSON.stringify(described), ...problems].join("\n\n"));
}

// Hints for an executor that can run any of the entries.
function executorHints(title: string, entries: CatalogEntry[]) {
  return {
    title,
    readOnlyHint: entries.every((e) => e.tier === "read"),
    destructiveHint: entries.some((e) => e.tier === "destructive"),
    idempotentHint: false,
    openWorldHint: true,
  };
}

const READ_ONLY_HINTS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

// The dynamic tool that runs a tool of the tier at the level.
export function executorName(level: DynamicLevel, tier: Tier): string {
  return level === 1 ? SINGLE_TOOL : level === 3 ? EXECUTE_TOOL : TIER_EXECUTORS[tier];
}

// Registers the dynamic tools for the entries, laid out as the level asks.
export function registerDynamicMode(
  server: McpServer,
  entries: CatalogEntry[],
  getSDK: () => CloudinaryCore,
  { level, inlineSchemas, appUriOf, hidden = [] }: DynamicOptions,
): void {
  const selected = new Map(entries.map((e) => [e.def.name, e]));
  const runnable = new Map([...selected, ...hidden.map((e) => [e.def.name, e] as const)]);
  const appMeta = (executor: string) => {
    const resourceUri = appUriOf?.(executor);
    return resourceUri ? { _meta: { ui: { resourceUri } } } : {};
  };

  if (level === 1) {
    registerSingleTool(server, entries, selected, runnable, getSDK, inlineSchemas, appMeta(SINGLE_TOOL));
    return;
  }

  const executorOf = (entry: CatalogEntry) =>
    level === 3 ? EXECUTE_TOOL : TIER_EXECUTORS[entry.tier];

  server.registerTool(SEARCH_TOOL, {
    description: `${SEARCH_DESCRIPTION}${inlineNote(inlineSchemas)}`,
    inputSchema: z.object({ search_terms: searchTerms }),
    annotations: { title: "Search Tools", ...READ_ONLY_HINTS },
  }, async (args) =>
    searchTools(entries, args.search_terms ?? [], executorOf, inlineSchemas));

  server.registerTool(DESCRIBE_TOOL, {
    description: DESCRIBE_DESCRIPTION,
    inputSchema: z.object({ tools: describedTools }),
    annotations: { title: "Describe Tool", ...READ_ONLY_HINTS },
  }, async (args) => describeTools(selected, args.tools, executorOf));

  const executeInput = z.object({ name: toolName, arguments: toolArguments });

  if (level === 3) {
    server.registerTool(EXECUTE_TOOL, {
      description:
        "Execute a tool by name. This can run any available tool, including ones that change or delete data.",
      inputSchema: executeInput,
      annotations: executorHints("Execute Tool", entries),
      ...appMeta(EXECUTE_TOOL),
    }, async (args, ctx) =>
      executeTool(
        runnable,
        args.name,
        args.arguments,
        getSDK,
        mcpServerContext(ctx),
      ));
    return;
  }

  for (const tier of TIERS) {
    const ofTier = entries.filter((e) => e.tier === tier);
    if (ofTier.length === 0) continue;

    server.registerTool(TIER_EXECUTORS[tier], {
      description: TIER_EXECUTOR_DESCRIPTIONS[tier],
      inputSchema: executeInput,
      annotations: executorHints(
        `Execute ${tier[0]?.toUpperCase()}${tier.slice(1)} Tool`,
        ofTier,
      ),
      ...appMeta(TIER_EXECUTORS[tier]),
    }, async (args, ctx) =>
      executeTier(
        tier,
        runnable,
        args.name,
        args.arguments,
        getSDK,
        mcpServerContext(ctx),
      ));
  }
}

// Registers level 1: search, describe and execute behind one tool.
function registerSingleTool(
  server: McpServer,
  entries: CatalogEntry[],
  selected: Map<string, CatalogEntry>,
  runnable: Map<string, CatalogEntry>,
  getSDK: () => CloudinaryCore,
  inlineSchemas: InlineSchemas | undefined,
  appMeta: { _meta?: { ui: { resourceUri: string } } },
): void {
  const executorOf = () => SINGLE_TOOL;

  server.registerTool(SINGLE_TOOL, {
    description:
      `Find, describe and execute Cloudinary tools. Set action to "search" to list tools (optionally with search_terms), "describe" to get the full description and input schema of tools, or "execute" to run the tool called name with arguments. Describe a tool before executing it for the first time.`,
    inputSchema: z.object({
      action: z.enum(["search", "describe", "execute"]).describe(
        "What to do",
      ),
      search_terms: searchTerms,
      tools: describedTools.optional(),
      name: toolName.optional(),
      arguments: toolArguments,
    }),
    annotations: executorHints("Cloudinary Tools", entries),
    ...appMeta,
  }, async (args, ctx) => {
    if (args.action === "search") {
      return searchTools(
        entries,
        args.search_terms ?? [],
        executorOf,
        inlineSchemas,
      );
    }
    if (args.action === "describe") {
      return args.tools?.length
        ? describeTools(selected, args.tools, executorOf)
        : errorResult('Action "describe" needs tools.');
    }
    return args.name
      ? executeTool(
        runnable,
        args.name,
        args.arguments,
        getSDK,
        mcpServerContext(ctx),
      )
      : errorResult('Action "execute" needs name.');
  });
}
