/*
 * Builds the MCP server for one request from its tool selection.
 */

import { attachApps, isCalledByApp, viewToolsOf, withAppResult, withoutPicker, withVisibility } from "../apps/attach.js";
import { APP_OF_TOOL } from "../apps/extensions.js";
import { type AppRouting, routerUri, setAppRouting } from "../apps/router.js";
import { rememberClientShowsApps } from "../apps/ui-hint.js";
import { SIGN_UPLOAD_TOOL, UPLOAD_FROM_DEVICE_TOOL } from "../apps/upload-from-device.js";
import { type UploadContext, uploadDefinition, uploadParameter, uploadRoutesOf } from "../apps/upload-routes.js";
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from "express";
import { attachInstructions, instructions } from "../server-info.js";
import * as z from "zod";
import { buildAnnotationFilter } from "../tools.js";
import { type CatalogEntry, ToolCatalog } from "./catalog.js";
import {
  describeCall,
  dynamicInstructions,
  isPublicDynamicCall,
  executorName,
  registerDescribeTool,
  registerDynamicMode,
  type RewriteFor,
  shortListInstructions,
} from "./dynamic.js";
import { CONFIGURE_TOOL, mcpConfigOf, withMcpConfig } from "./configure.js";
import {
  DESCRIBE_MCP_ANNOTATIONS,
  DESCRIBE_MCP_DESCRIPTION,
  DESCRIBE_MCP_META,
  DESCRIBE_MCP_TOOL,
  describeMcpEntry,
  describeMcpInput,
  describeMcpTool,
} from "./describe.js";
import { SelectionError } from "./errors.js";
import { withFormat } from "./format.js";
import {
  createServer,
  type SelectionFlags,
  type ServerDeps,
} from "./generated.js";
import { declareOutputSchemas, withStructuredContent } from "./output.js";
import { Policy, type PolicyOptions } from "./policy.js";
import { showListedTools } from "./quality.js";
import {
  DEFAULT_DYNAMIC_LEVEL,
  type DynamicLevel,
  type Mode,
  OUTPUT_SCHEMAS_FLAG,
  type ResolvedSelection,
  Selection,
} from "./selection.js";

// The serve filters that a policy takes over.
type ServerFilters = Pick<
  ServerDeps,
  "allowedTools" | "scopes" | "annotationFilter" | "dynamic"
>;

export type OperatorOptions = Pick<PolicyOptions, "limit" | "features" | "select">;

// Modes served unless the caller passes its own list.
export const AVAILABLE_MODES: Mode[] = ["named", "dynamic"];

// Level that the server's own dynamic option stands for.
const SERVER_DYNAMIC_LEVEL: DynamicLevel = 3;

const LIMIT_ENV = "CLOUDINARY_MCP_LIMIT";
const FEATURES_ENV = "CLOUDINARY_MCP_FEATURES";
const MODE_ENV = "CLOUDINARY_MCP_MODE";
const SELECT_ENV = "CLOUDINARY_MCP_SELECT";
const SERVER_MODES = ["dynamic"] as const;

// Returns the server mode of the command line, or of the environment.
function serverMode(flags: SelectionFlags): SelectionFlags["mode"] {
  const mode = flags.mode ?? process.env[MODE_ENV]?.trim();
  if (!mode) return undefined;
  const known = SERVER_MODES.find((m) => m === mode);
  if (!known) {
    throw new Error(
      `${MODE_ENV} must be one of ${SERVER_MODES.join(", ")}; got "${mode}".`,
    );
  }
  return known;
}

// Builds the policy from the command line, with the limit, features, mode and selection also read from the environment.
export function policyFromFlags(flags: SelectionFlags): Policy {
  const features = flags.features ?? process.env[FEATURES_ENV]?.split(",");
  const policy = createPolicy({
    allowedTools: flags.tool,
    scopes: flags.scope,
    annotationFilter: buildAnnotationFilter(flags["tool-annotations"]),
    dynamic: serverMode(flags) === "dynamic",
  }, {
    limit: flags.limit ?? process.env[LIMIT_ENV],
    features: features?.map((f) => f.trim()).filter(Boolean),
    select: flags.select ?? process.env[SELECT_ENV],
  });
  // An invalid selection fails at start-up, not on the first connection.
  if (policy.select !== undefined) resolveSelection(undefined, policy);
  return policy;
}

// A request for a selection given as the path after /mcp/.
function selectRequest(select: string): Request {
  const path = select.startsWith("/mcp") ? select : `/mcp/${select.replace(/^\/+/, "")}`;
  return new Request(new URL(path, "http://localhost"));
}

// Builds the policy from the server's filters and the operator's options.
export function createPolicy(
  filters: ServerFilters = {},
  options: OperatorOptions = {},
): Policy {
  return new Policy({
    ...options,
    tools: filters.allowedTools,
    scopes: filters.scopes,
    annotationFilter: filters.annotationFilter,
    forcedLevel: filters.dynamic ? SERVER_DYNAMIC_LEVEL : undefined,
  }, ToolCatalog.load());
}

// Resolves what a request is served; with no request, the policy's selection, or else the default.
export function resolveSelection(
  req: Request | undefined,
  policy: Policy = createPolicy(),
  availableModes: Mode[] = AVAILABLE_MODES,
): ResolvedSelection {
  const catalog = ToolCatalog.load();
  const request = req ?? selectRequest(policy.select ?? "");
  const requested = Selection.fromRequest(request).resolve(catalog);
  const resolved = policy.apply(requested);

  if (!availableModes.includes(resolved.mode)) {
    throw new SelectionError(
      "mode_not_available",
      `Mode "${resolved.mode}" is not available on this server.`,
      availableModes,
    );
  }
  return resolved;
}

// Whether a tool call needs no credentials: a public tool called by name, or a dynamic call that only reads the catalog.
export function isPublicCall(name: string, args?: unknown): boolean {
  return ToolCatalog.load().isPublic(name) || isPublicDynamicCall(name, args);
}

// Creates the server with the tools the request selects, within the policy.
export function createServerForRequest(
  req: Request | undefined,
  deps: ServerDeps,
  policy: Policy = createPolicy(deps),
) {
  const apps = deps.mcpApps ?? [];
  const selection = resolveSelection(req, policy);
  // The file picker needs its app, and sign-upload to sign what it uploads. A listed picker is
  // hidden when the tools are listed (picker.ts), as only then the server knows what it has.
  const pickerApp = apps.includes("asset-upload");
  const signs = selection.tools.includes(SIGN_UPLOAD_TOOL);
  const resolved: ResolvedSelection = {
    ...selection,
    tools: pickerApp ? selection.tools : withoutPicker(selection.tools),
    named: pickerApp ? selection.named : withoutPicker(selection.named),
    dynamic: pickerApp && signs ? selection.dynamic : withoutPicker(selection.dynamic),
  };
  const { mode, level, named, dynamic, format, features, quality } = resolved;
  const config = mcpConfigOf(req, resolved);
  const outputSchemas = features.includes(OUTPUT_SCHEMAS_FLAG);
  const catalog = ToolCatalog.load();
  const entriesOf = (names: string[]) =>
    names.map((name) => catalog.get(name)).filter((e): e is CatalogEntry => e !== undefined);
  const listed = entriesOf(named);
  const shortened = named.filter((name) => quality?.[name]);
  const shortList = shortened.length > 0;
  // The policy has already applied the server's own tool list and dynamic option.
  const selected: ServerDeps = {
    ...deps,
    allowedTools: named,
    dynamic: false,
    wrapTool: (def) => {
      const formatted = withFormat(withMcpConfig(withAppResult(withVisibility(def, apps), apps), config), format);
      return outputSchemas
        ? withStructuredContent(formatted, format, deps.logger)
        : formatted;
    },
  };
  // The configuration app reads tool definitions through an app-only tool.
  const configApp = apps.includes("mcp-config");
  const describeListed = configApp && named.includes(CONFIGURE_TOOL);
  const describeHidden = configApp && !describeListed && dynamic.includes(CONFIGURE_TOOL);
  // What the connection's uploads depend on, read again for every request.
  const uploadsOf = ({ server, getClient }: ReturnType<typeof createServer>): UploadContext => ({
    server,
    getClient,
    apps,
    dynamic: new Set(dynamic),
    executors: new Set(mode === "named" ? [] : entriesOf(dynamic).map((e) => executorName(level, e.tier))),
  });
  // Every definition a request is shown says how it can upload a local file.
  const rewriteOf = (uploads: UploadContext): RewriteFor => async (ctx) => {
    const routes = await uploadRoutesOf(uploads, ctx);
    return {
      shown: (tool) => tool !== UPLOAD_FROM_DEVICE_TOOL || routes.picker,
      definition: (tool, definition) => uploadDefinition(tool, definition, routes),
      parameter: (_tool, schema) => uploadParameter(schema, routes),
    };
  };
  const registerDescribe = (server: ReturnType<typeof createServer>["server"], rewriteFor: RewriteFor) => {
    if (!describeListed) return;
    server.registerTool(DESCRIBE_MCP_TOOL, {
      description: DESCRIBE_MCP_DESCRIPTION,
      inputSchema: z.object(describeMcpInput),
      annotations: DESCRIBE_MCP_ANNOTATIONS,
      _meta: DESCRIBE_MCP_META,
    }, async (args, ctx) => describeMcpTool(args.tool, await rewriteFor(ctx)));
  };
  // What comes before the instructions for this server's way of listing tools.
  const introduction = mode === "named"
    ? (shortList ? [shortListInstructions(DEFAULT_DYNAMIC_LEVEL)] : [])
    : [dynamicInstructions(level, named.length > 0), ...(shortList ? [shortListInstructions(level)] : [])];
  const introduced = (text: string) => [...introduction, text].join("\n\n");
  const viewTools = new Set(viewToolsOf(named, apps));
  const create = () => {
    const made = createServer({ ...selected, instructions: introduced(instructions) });
    rememberClientShowsApps(made.server, deps.clientShowsApps);
    return made;
  };
  if (mode === "named") {
    const created = create();
    const uploads = uploadsOf(created), rewriteFor = rewriteOf(uploads);
    registerDescribe(created.server, rewriteFor);
    if (outputSchemas) declareOutputSchemas(created.server, format, deps.logger);
    showListedTools(created.server, listed, quality, describeCall(DEFAULT_DYNAMIC_LEVEL));
    if (shortList) {
      registerDescribeTool(created.server, [], { listed, quality, rewriteFor });
    }
    attachApps(created.server, created.getClient, { apps, named, dynamic: [], shortened, uploads, logger: deps.logger });
    attachInstructions(uploads, viewTools, introduced);
    return created;
  }

  const created = create();
  const uploads = uploadsOf(created), rewriteFor = rewriteOf(uploads);
  const entries = entriesOf(dynamic)
    .map((e) => ({ ...e, def: withFormat(withMcpConfig(withAppResult(e.def, apps), config), format) }));
  registerDescribe(created.server, rewriteFor);
  // The listed tools are registered before the dynamic ones, which declare no output schema.
  if (outputSchemas) declareOutputSchemas(created.server, format, deps.logger);
  showListedTools(created.server, listed, quality, describeCall(level));
  // What the apps need: how to call each tool they use, and the app tools each executor runs.
  const enabledApps = new Set(apps);
  const routing: AppRouting = {
    calls: Object.fromEntries([
      ...listed.filter((e) => isCalledByApp(e.def, apps)).map((e) => [e.def.name, {}]),
      ...entries.filter((e) => isCalledByApp(e.def, apps)).map((e) => [e.def.name, { via: executorName(level, e.tier), ...(level === 1 ? { single: true } : {}) }]),
    ]),
    routers: {},
  };
  const hidden = describeHidden ? [describeMcpEntry(rewriteFor)] : [];
  if (describeListed) routing.calls[DESCRIBE_MCP_TOOL] = {};
  for (const e of hidden) {
    routing.calls[e.def.name] = { via: executorName(level, e.tier), ...(level === 1 ? { single: true } : {}) };
  }
  for (const e of entries) {
    const app = APP_OF_TOOL[e.def.name];
    if (!app || !enabledApps.has(app)) continue;
    (routing.routers[executorName(level, e.tier)] ??= {})[e.def.name] = app;
  }
  attachApps(created.server, created.getClient, { apps, named, dynamic, shortened, routing, uploads, logger: deps.logger });
  attachInstructions(uploads, viewTools, introduced);
  setAppRouting(created.server, routing);
  registerDynamicMode(created.server, entries, created.getClient, {
    level,
    inlineSchemas: resolved.inlineSchemas,
    // Without apps no executor is marked.
    calledByApp: apps.length > 0
      ? (executor) => Object.values(routing.calls).some((how) => how.via === executor)
      : undefined,
    appUriOf: (executor) => routing.routers[executor] ? routerUri(executor) : undefined,
    hidden,
    listed,
    quality,
    rewriteFor,
  });
  return created;
}

// Converts an Express request to the web request the selection reads.
export function toWebRequest(req: ExpressRequest): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(",") : value);
    }
  }
  return new Request(`${req.protocol}://${req.get("host") ?? "localhost"}${req.originalUrl}`, { headers });
}

// Answers 400 and returns true when the request's selection is invalid.
export function rejectInvalidSelection(
  req: ExpressRequest,
  res: ExpressResponse,
  policy?: Policy,
): boolean {
  try {
    resolveSelection(toWebRequest(req), policy);
    return false;
  } catch (error) {
    if (!(error instanceof SelectionError)) throw error;
    res.status(400).json(error.toJSON());
    return true;
  }
}
