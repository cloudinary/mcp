/*
 * Builds the MCP server for one request from its tool selection.
 */

import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from "express";
import type { MCPServerFlags } from "../flags.js";
import { instructions } from "../server-info.js";
import { createMCPServer } from "../server.js";
import { buildAnnotationFilter } from "../tools.js";
import { type CatalogEntry, ToolCatalog } from "./catalog.js";
import { dynamicInstructions, registerDynamicMode } from "./dynamic.js";
import { SelectionError } from "./errors.js";
import { withFormat } from "./format.js";
import { declareOutputSchemas, withStructuredContent } from "./output.js";
import { Policy, type PolicyOptions } from "./policy.js";
import {
  type DynamicLevel,
  INLINE_SCHEMAS_FLAG,
  type Mode,
  OUTPUT_SCHEMAS_FLAG,
  type ResolvedSelection,
  Selection,
} from "./selection.js";

type ServerDeps = Parameters<typeof createMCPServer>[0];

// The serve filters that a policy takes over.
type ServerFilters = Pick<
  ServerDeps,
  "allowedTools" | "scopes" | "annotationFilter" | "dynamic"
>;

export type OperatorOptions = Pick<PolicyOptions, "limit" | "features">;

// Modes served unless the caller passes its own list.
export const AVAILABLE_MODES: Mode[] = ["named", "dynamic"];

// Level that the server's own dynamic option stands for.
const SERVER_DYNAMIC_LEVEL: DynamicLevel = 3;

const LIMIT_ENV = "CLOUDINARY_MCP_LIMIT";
const FEATURES_ENV = "CLOUDINARY_MCP_FEATURES";
const MODE_ENV = "CLOUDINARY_MCP_MODE";
const SERVER_MODES = ["dynamic"] as const;

// Returns the server mode of the command line, or of the environment.
function serverMode(flags: MCPServerFlags): MCPServerFlags["mode"] {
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

// Builds the policy from the command line, with the limit, features and mode also read from the environment.
export function policyFromFlags(flags: MCPServerFlags): Policy {
  const features = flags.features ?? process.env[FEATURES_ENV]?.split(",");
  return createPolicy({
    allowedTools: flags.tool,
    scopes: flags.scope,
    annotationFilter: buildAnnotationFilter(flags["tool-annotations"]),
    dynamic: serverMode(flags) === "dynamic",
  }, {
    limit: flags.limit ?? process.env[LIMIT_ENV],
    features: features?.map((f) => f.trim()).filter(Boolean),
  });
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

// Resolves what a request is served; with no request, every tool the policy allows.
export function resolveSelection(
  req: Request | undefined,
  policy: Policy = createPolicy(),
  availableModes: Mode[] = AVAILABLE_MODES,
): ResolvedSelection {
  const catalog = ToolCatalog.load();
  const requested = req
    ? Selection.fromRequest(req).resolve(catalog)
    : Selection.parse("").resolve(catalog, catalog.toolNames);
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

// Creates the server with the tools the request selects, within the policy.
export function createServerForRequest(
  req: Request | undefined,
  deps: ServerDeps,
  policy: Policy = createPolicy(deps),
) {
  const { mode, level, named, dynamic, format, features } = resolveSelection(
    req,
    policy,
  );
  const outputSchemas = features.includes(OUTPUT_SCHEMAS_FLAG);
  // The policy has already applied the server's own tool list and dynamic option.
  const selected: ServerDeps = {
    ...deps,
    allowedTools: named,
    dynamic: false,
    wrapTool: (def) => {
      const formatted = withFormat(def, format);
      return outputSchemas
        ? withStructuredContent(formatted, format, deps.logger)
        : formatted;
    },
  };
  if (mode === "named") {
    const created = createMCPServer(selected);
    if (outputSchemas) declareOutputSchemas(created.server, format, deps.logger);
    return created;
  }

  const created = createMCPServer({
    ...selected,
    mcpApps: named.length > 0 ? deps.mcpApps : [],
    instructions: `${
      dynamicInstructions(level, named.length > 0)
    }\n\n${instructions}`,
  });
  const catalog = ToolCatalog.load();
  const entries = dynamic
    .map((name) => catalog.get(name))
    .filter((e): e is CatalogEntry => e !== undefined)
    .map((e) => ({ ...e, def: withFormat(e.def, format) }));
  // The listed tools are registered before the dynamic ones, which declare no output schema.
  if (outputSchemas) declareOutputSchemas(created.server, format, deps.logger);
  registerDynamicMode(created.server, entries, created.getClient, {
    level,
    inlineSchemas: features.includes(INLINE_SCHEMAS_FLAG),
  });
  return created;
}

// Converts an Express request to the web request the selection reads.
function toWebRequest(req: ExpressRequest): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(",") : value);
    }
  }
  return new Request(`http://localhost${req.originalUrl}`, { headers });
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
