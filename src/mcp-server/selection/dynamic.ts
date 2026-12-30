/*
 * Dynamic mode: tools are found, described and executed through a few fixed tools.
 */

import type { CallToolResult, McpServer, ServerContext } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { CloudinaryCore } from "../../core.js";
import { type MCPServerContext, mcpServerContext } from "../shared.js";
import type { CatalogEntry, Tier } from "./catalog.js";
import { matchesName, nameKey, withoutClientPrefix, wordsOf } from "./names.js";
import { findParameters, inputSchemaOf, type JsonSchema, parametersOf } from "./parameters.js";
import { definitionOf, parameterSchemaOf, summary, unknownArguments, validateArguments } from "./quality.js";
import { describedQuality, type DynamicLevel, FULL, type InlineSchemas, type Level, levelOf, qualityFor, readQuality, type ToolQuality } from "./selection.js";

export type DynamicOptions = {
  level: DynamicLevel;
  // How many of the best search hits carry their input schema; none when absent.
  inlineSchemas?: InlineSchemas | undefined;
  // The app resource of an executor, when it can run a tool with an app.
  appUriOf?: (executor: string) => string | undefined;
  // True when an app runs a tool through the executor.
  calledByApp?: ((executor: string) => boolean) | undefined;
  // Tools the executors run that search and describe leave out.
  hidden?: CatalogEntry[];
  // Tools in the tool list, which describe also covers.
  listed?: CatalogEntry[];
  // How much of each definition is shown; in full when a tool is absent.
  quality?: Record<string, ToolQuality> | undefined;
  // What a request changes in the definitions it is shown.
  rewriteFor?: RewriteFor | undefined;
};

// Definitions are shared between requests, so a rewrite returns a copy.
export type Rewrite = {
  // False for a tool that does not work on this connection: it is neither found nor described.
  shown: (tool: string) => boolean;
  definition: <D extends { description: string; inputSchema: JsonSchema | null }>(tool: string, definition: D) => D;
  parameter: (tool: string, schema: JsonSchema) => JsonSchema;
};
export type RewriteFor = (ctx: Pick<ServerContext, "mcpReq">) => Promise<Rewrite>;

const AS_IS: Rewrite = { shown: () => true, definition: (_tool, definition) => definition, parameter: (_tool, schema) => schema };

const SEARCH_TOOL = "search-tools";
const DESCRIBE_TOOL = "describe-tool";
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
  read: "execute-read",
  write: "execute-write",
  destructive: "execute-destructive",
};

const TIER_EXECUTOR_DESCRIPTIONS: Record<Tier, string> = {
  read: "Execute a read-only tool by name. Refuses any tool that is not read-only.",
  write:
    "Execute a tool that creates or changes data, by name. Refuses read-only and destructive tools.",
  destructive:
    "Execute a tool that deletes or overwrites data, by name. Refuses any other tool.",
};

const SEARCH_DESCRIPTION =
  "Find more tools. Without search terms, every one is returned; with them, the best matches come first. Terms are matched against tool name, group and the first line of the description.";
const DESCRIBE_DESCRIPTION =
  "Get the description and input schema of one or more tools, or only the parameters you name. Call this before executing a tool for the first time.";
const DESCRIBE_LISTED_DESCRIPTION =
  "Get a longer definition of one or more tools, or only the parameters you name. The tool list has short definitions; call this when you need more than they say. Quality max returns the complete text.";

// The levels describe takes. At low there is nothing to describe.
const DESCRIBE_QUALITIES = ["max", "auto:best", "auto:good", "auto:eco"] as const;

const searchTerms = z.array(z.string()).optional().describe(
  "Case-insensitive substrings. A tool is returned if any term matches. Omit to list every tool.",
);
const describedTools = z.array(z.object({
  name: z.string().describe("The name of the tool"),
  parameters: z.array(z.string()).optional().describe(
    "Return only these parameters. Omit for the whole definition.",
  ),
  quality: z.enum(DESCRIBE_QUALITIES).optional().describe(
    "How much text to return, from everything (max) to the main parameters only (auto:eco)",
  ),
})).describe("The tools to describe");
const toolName = z.string().describe("The name of the tool to execute");
const toolArguments = z.looseObject({}).optional().describe(
  "Arguments for the tool as a JSON object, matching the schema returned for the tool.",
);

// Names the groups the tools are in, as "video (live-streams, canvas), settings (triggers)".
function groupList(entries: CatalogEntry[]): string {
  const groups = new Map<string, Set<string>>();
  for (const name of entries.flatMap((e) => e.subModules)) {
    const [module = "", subModule = ""] = name.split(":");
    groups.set(module, (groups.get(module) ?? new Set()).add(subModule));
  }
  return [...groups].map(([module, subModules]) => `${module} (${[...subModules].join(", ")})`).join(", ");
}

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

// The tool, and its action, that describes tools at a level.
export function describeCall(level: DynamicLevel): string {
  return level === 1 ? `${SINGLE_TOOL} with action "describe"` : DESCRIBE_TOOL;
}

// Says that the tool list is shortened.
export function shortListInstructions(level: DynamicLevel): string {
  return `The tool list has short definitions. For more about a tool, or about parameters it only names, call ${describeCall(level)}; quality max returns the complete text.`;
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
2. Call it with action "describe" for the tool's description and input schema.
3. Call it with action "execute", the tool name and arguments.
${outro}`;
  }

  const executor = level === 3
    ? `Call ${EXECUTE_TOOL}`
    : `Call that executor (${Object.values(TIER_EXECUTORS).join(", ")})`;
  return `${intro} ${SEARCH_TOOL}:
1. Call ${SEARCH_TOOL} to find a tool. Each result names the executor to use.
2. Call ${DESCRIBE_TOOL} for its description and input schema.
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
  given: string,
  args: unknown,
  getSDK: () => CloudinaryCore,
  ctx: MCPServerContext,
  quality: DynamicOptions["quality"],
): Promise<CallToolResult> {
  const name = servedNames(selected)(given);
  const entry = selected.get(name);
  const def = entry?.def;
  if (!def) {
    return errorResult(
      `Unknown tool: ${name}. Search the tools to list the available ones.`,
    );
  }

  try {
    // A model that sees a shortened tool can guess a name; a dropped guess would go unnoticed.
    const strict = quality?.[name] !== undefined;
    if (!def.args) {
      const unknown = strict ? unknownArguments(entry, args) : undefined;
      if (unknown) return errorResult(`Invalid input for tool ${name}: ${unknown}`);
      return await def.tool(getSDK(), ctx);
    }
    const parsed = await validateArguments(entry, args, z.object(def.args)["~standard"].validate, strict);
    if (parsed.issues) {
      return errorResult(
        `Invalid input for tool ${name}:\n<issues>\n${
          z.prettifyError({ issues: parsed.issues })
        }\n</issues>`,
      );
    }
    return await def.tool(getSDK(), parsed.value as Record<string, unknown>, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return errorResult(`Error executing tool ${name}: ${message}`);
  }
}

// Runs a selected tool only through the executor of its own tier.
export async function executeTier(
  tier: Tier,
  selected: Map<string, CatalogEntry>,
  given: string,
  args: unknown,
  getSDK: () => CloudinaryCore,
  ctx: MCPServerContext,
  quality?: DynamicOptions["quality"],
): Promise<CallToolResult> {
  const name = servedNames(selected)(given);
  const entry = selected.get(name);
  if (entry && entry.tier !== tier) {
    return errorResult(
      `Tool ${name} is ${entry.tier}. Call it with ${
        TIER_EXECUTORS[entry.tier]
      }, not ${TIER_EXECUTORS[tier]}.`,
    );
  }
  return executeTool(selected, name, args, getSDK, ctx, quality);
}

// Scores a tool against the terms: name and group matches outrank summary matches.
// Names and groups are compared by their words, and a whole name in any style; the summary also as typed.
function matchScore(entry: CatalogEntry, terms: string[]): number {
  const text = summary(entry.def.description).toLowerCase();
  let score = 0;
  for (const term of terms) {
    const words = wordsOf(withoutClientPrefix(term));
    if (matchesName(term, entry.def.name, entry.subModules)) score += 2;
    else if (text.includes(term.toLowerCase()) || (words && text.includes(words))) score += 1;
  }
  return score;
}

// Lists the tools matching the terms, best first; every tool when there are no terms.
function searchTools(
  entries: CatalogEntry[],
  terms: string[],
  executorOf: (entry: CatalogEntry) => string,
  inlineSchemas: InlineSchemas | undefined,
  quality: DynamicOptions["quality"],
  rewrite: Rewrite,
): CallToolResult {
  const inlineHits = inlineSchemas === "all" ? Infinity : inlineSchemas ?? 0;
  const found = entries
    .filter((entry) => rewrite.shown(entry.def.name))
    .map((entry) => ({ entry, score: matchScore(entry, terms) }))
    .filter(({ score }) => terms.length === 0 || score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }, rank) => {
      const { name, description } = entry.def;
      // A schema is large, so a listing without terms carries none.
      const inline = terms.length > 0 && rank < inlineHits
        ? rewrite.definition(name, definitionOf(entry, describedQuality(qualityFor(quality, name))))
        : undefined;
      return {
        name,
        // With a schema, the description also says which parameters exclude each other.
        description: inline
          ? (quality?.[name] ? inline : rewrite.definition(name, definitionOf(entry, { level: "good" }))).description
          : summary(description),
        module: entry.subModules[0],
        execute_with: executorOf(entry),
        ...(inline ? { input_schema: inline.inputSchema } : {}),
      };
    });
  if (found.length === 0 && terms.length > 0) {
    return textResult(
      `No match for ${terms.map((term) => `"${term}"`).join(", ")}. Tools in the tool list are not searched. Search by a group name instead: ${groupList(entries)}.`,
    );
  }
  return textResult(JSON.stringify(found));
}

type DescribeRequest = {
  name: string;
  parameters?: string[] | undefined;
  quality?: typeof DESCRIBE_QUALITIES[number] | undefined;
};

type DescribeOptions = {
  // The tools run through an executor, and the ones in the tool list.
  dynamic: Map<string, CatalogEntry>;
  listed: Map<string, CatalogEntry>;
  executorOf: (entry: CatalogEntry) => string;
  quality: DynamicOptions["quality"];
};

// Finds the served tool a name stands for, in any style and with a client's prefix, as in "mcp__cld__search_assets".
// A name that stands for none is returned as given.
function servedNames(...served: Map<string, CatalogEntry>[]): (given: string) => string {
  const names = new Map(served.flatMap((tools) => [...tools.keys()]).map((name) => [nameKey(name), name]));
  return (given) => names.get(nameKey(given)) ?? names.get(nameKey(withoutClientPrefix(given))) ?? given;
}

// Merges the requests for the same tool and quality: the parameters asked for, or undefined
// for the whole definition. Each is answered once, so the catalog bounds the response.
function mergeRequests(requests: DescribeRequest[], options: DescribeOptions) {
  const { dynamic, listed, quality } = options;
  const servedName = servedNames(dynamic, listed);
  const merged = new Map<string, { name: string; quality: ToolQuality; parameters: Set<string> | undefined }>();
  for (const { name: given, parameters, quality: asked } of requests) {
    const name = servedName(given);
    const wanted = asked
      ? { level: readQuality(asked) }
      : parameters?.length
      ? FULL
      : describedQuality(qualityFor(quality, name), listed.has(name));
    const key = `${wanted.level}${wanted.parameters ? " own" : ""} ${name}`;
    const known = merged.get(key);
    if (!known) {
      merged.set(key, { name, quality: wanted, parameters: parameters?.length ? new Set(parameters) : undefined });
    } else if (!parameters?.length) {
      known.parameters = undefined;
    } else {
      for (const parameter of parameters) known.parameters?.add(parameter);
    }
  }
  return [...merged.values()];
}

// Returns the named parameters of a tool by path, and the names it does not have.
function pickParameters(entry: CatalogEntry, names: Set<string>, level: Level, rewrite: Rewrite) {
  const all = parametersOf(entry);
  const found: Record<string, JsonSchema> = {};
  const unknown: string[] = [];
  for (const name of names) {
    const matches = findParameters(all, name);
    if (matches.length === 0) unknown.push(name);
    for (const match of matches) {
      found[match.path] = rewrite.parameter(entry.def.name, parameterSchemaOf(entry.def.name, match, level));
    }
  }
  return { found, unknown, valid: [...new Set(all.map((p) => p.name))] };
}

// Returns the definition of the requested tools, or of the parameters named for them.
function describeTools(
  requests: DescribeRequest[],
  options: DescribeOptions,
  rewrite: Rewrite,
): CallToolResult {
  const { dynamic, listed, executorOf } = options;
  const described: unknown[] = [];
  const unknownTools: string[] = [];
  const problems: string[] = [];
  for (const { name, quality, parameters } of mergeRequests(requests, options)) {
    const entry = dynamic.get(name) ?? listed.get(name);
    if (!entry || !rewrite.shown(name)) {
      unknownTools.push(name);
      continue;
    }
    const call = dynamic.has(name) ? { execute_with: executorOf(entry) } : { call: "directly" };
    if (!parameters) {
      const { description, inputSchema } = rewrite.definition(name, definitionOf(entry, quality));
      described.push({ name, description, ...call, input_schema: inputSchema });
      continue;
    }
    const { found, unknown, valid } = pickParameters(entry, parameters, levelOf(quality.level), rewrite);
    if (unknown.length > 0) {
      problems.push(
        `Unknown parameters of ${name}: ${unknown.join(", ")}. Valid parameters: ${valid.join(", ") || "none"}`,
      );
    }
    if (Object.keys(found).length > 0) {
      const usesDefs = JSON.stringify(found).includes('"#/$defs/');
      described.push({
        name,
        ...call,
        parameters: found,
        ...(usesDefs ? { $defs: inputSchemaOf(entry)?.["$defs"] } : {}),
      });
    }
  }
  if (unknownTools.length > 0) {
    problems.unshift(`Unknown tools: ${[...new Set(unknownTools)].join(", ")}`);
  }
  // Nothing found is an error; otherwise the problems follow what was found.
  return described.length === 0 && problems.length > 0
    ? errorResult(problems.join("\n\n"))
    : textResult([JSON.stringify(described), ...problems].join("\n\n"));
}

const byName = (entries: CatalogEntry[]) => new Map(entries.map((e) => [e.def.name, e]));

// Registers the tool that describes tools; the only dynamic tool of a server that lists them all.
export function registerDescribeTool(
  server: McpServer,
  entries: CatalogEntry[],
  { listed = [], quality, rewriteFor }: Pick<DynamicOptions, "listed" | "quality" | "rewriteFor">,
  executorOf: (entry: CatalogEntry) => string = () => "",
): void {
  const options = { dynamic: byName(entries), listed: byName(listed), executorOf, quality };
  server.registerTool(DESCRIBE_TOOL, {
    description: entries.length > 0 ? DESCRIBE_DESCRIPTION : DESCRIBE_LISTED_DESCRIPTION,
    inputSchema: z.object({ tools: describedTools }),
    annotations: { title: "Describe Tool", ...READ_ONLY_HINTS },
  }, async (args, ctx) => describeTools(args.tools, options, await rewriteFor?.(ctx) ?? AS_IS));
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
  options: DynamicOptions,
): void {
  const { level, inlineSchemas, appUriOf, calledByApp, hidden = [], quality, rewriteFor } = options;
  const runnable = byName([...entries, ...hidden]);
  const appMeta = (executor: string) => {
    const resourceUri = appUriOf?.(executor);
    // An executor no app needs is for the model only, so a host refuses it to an app.
    const visibility = calledByApp && !calledByApp(executor) ? { visibility: ["model"] } : {};
    const ui = { ...(resourceUri ? { resourceUri } : {}), ...visibility };
    return Object.keys(ui).length > 0 ? { _meta: { ui } } : {};
  };

  if (level === 1) {
    registerSingleTool(server, entries, runnable, getSDK, options, appMeta(SINGLE_TOOL));
    return;
  }

  const executorOf = (entry: CatalogEntry) =>
    level === 3 ? EXECUTE_TOOL : TIER_EXECUTORS[entry.tier];

  server.registerTool(SEARCH_TOOL, {
    description: `${SEARCH_DESCRIPTION} Groups: ${groupList(entries)}.${inlineNote(inlineSchemas)}`,
    inputSchema: z.object({ search_terms: searchTerms }),
    annotations: { title: "Search Tools", ...READ_ONLY_HINTS },
  }, async (args, ctx) =>
    searchTools(entries, args.search_terms ?? [], executorOf, inlineSchemas, quality, await rewriteFor?.(ctx) ?? AS_IS));

  registerDescribeTool(server, entries, options, executorOf);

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
        quality,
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
        quality,
      ));
  }
}

// Registers level 1: search, describe and execute behind one tool.
function registerSingleTool(
  server: McpServer,
  entries: CatalogEntry[],
  runnable: Map<string, CatalogEntry>,
  getSDK: () => CloudinaryCore,
  { inlineSchemas, listed = [], quality, rewriteFor }: DynamicOptions,
  appMeta: { _meta?: { ui: { resourceUri?: string; visibility?: string[] } } },
): void {
  const executorOf = () => SINGLE_TOOL;
  const describeOptions = { dynamic: byName(entries), listed: byName(listed), executorOf, quality };

  server.registerTool(SINGLE_TOOL, {
    description:
      `Find, describe and execute Cloudinary tools. Set action to "search" to list tools (optionally with search_terms), "describe" to get the description and input schema of tools, or "execute" to run the tool called name with arguments. Describe a tool before executing it for the first time. Search terms can be the groups of the tools: ${groupList(entries)}.`,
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
        quality,
        await rewriteFor?.(ctx) ?? AS_IS,
      );
    }
    if (args.action === "describe") {
      return args.tools?.length
        ? describeTools(args.tools, describeOptions, await rewriteFor?.(ctx) ?? AS_IS)
        : errorResult('Action "describe" needs tools.');
    }
    return args.name
      ? executeTool(
        runnable,
        args.name,
        args.arguments,
        getSDK,
        mcpServerContext(ctx),
        quality,
      )
      : errorResult('Action "execute" needs name.');
  });
}
