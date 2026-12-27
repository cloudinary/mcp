/*
 * Operator policy: what a request may select, set by whoever runs the server.
 */

import type { MCPScope } from "../scopes.js";
import type { MCPToolAnnotationFilter } from "../tools.js";
import type { AnyToolDefinition, ToolCatalog } from "./catalog.js";
import { SelectionError } from "./errors.js";
import {
  DYNAMIC_LEVELS,
  type DynamicLevel,
  INLINE_SCHEMAS_FLAG,
  inlineSchemasOf,
  parseFeatures,
  PUBLIC_FLAG,
  type ResolvedSelection,
  Selection,
  type Settings,
} from "./selection.js";

export type PolicyOptions = {
  // Selection the served tools must stay inside, in the selection syntax.
  // Flags named in it are the only flags a request may use.
  limit?: string | undefined;
  // Feature flags turned on for every request.
  features?: string[] | undefined;
  // Names of the only tools that may be served.
  tools?: string[] | undefined;
  // Serve only tools whose scopes are all in this list.
  scopes?: MCPScope[] | undefined;
  // Serve only tools whose annotations match.
  annotationFilter?: MCPToolAnnotationFilter | undefined;
  // Serve every request through the dynamic tools at this level.
  forcedLevel?: DynamicLevel | undefined;
  // Selection served when there is no request (stdio), in the syntax of the URL path after /mcp/.
  select?: string | undefined;
};

export class Policy {
  // Undefined when every tool may be served.
  private readonly tools: Set<string> | undefined;
  // Undefined when every flag may be used.
  private readonly flags: Set<string> | undefined;
  private readonly levels: Set<DynamicLevel>;
  private readonly features: Settings;
  private readonly forcedLevel: DynamicLevel | undefined;
  // Selection served when there is no request; undefined serves every allowed tool.
  readonly select: string | undefined;

  constructor(options: PolicyOptions, catalog: ToolCatalog) {
    if (options.limit !== undefined && options.limit.trim() === "") {
      throw new SelectionError(
        "invalid_component",
        "A limit cannot be empty.",
      );
    }
    if (options.select !== undefined && options.select.trim() === "") {
      throw new SelectionError(
        "invalid_component",
        "A selection cannot be empty; use default for the default tools.",
      );
    }
    this.select = options.select?.trim();
    const limit = Selection.parse(options.limit ?? "");
    if (
      limit.settings.qualities.length > 0 || limit.settings.parameterQualities.length > 0
      || limit.url.some((c) => c.quality)
    ) {
      throw new SelectionError(
        "invalid_component",
        "A limit cannot set the quality of tool definitions.",
      );
    }
    const { flags, levels, anyLevel, formats } = limit.settings;
    if (formats.length > 0) {
      throw new SelectionError(
        "invalid_component",
        "A limit cannot set the output format.",
      );
    }
    if (limit.settings.inlineSchemas.some((value) => value !== undefined)) {
      throw new SelectionError(
        "invalid_component",
        `A limit cannot set a value for ${INLINE_SCHEMAS_FLAG}.`,
      );
    }

    let allowed = limit.url.length > 0
      ? limit.toolNames(catalog, catalog.toolNames)
      : undefined;
    if (options.tools?.length) {
      const named = new Set(options.tools);
      allowed = (allowed ?? catalog.toolNames).filter((n) => named.has(n));
    }
    const scopes = options.scopes ?? [];
    const annotations = options.annotationFilter ?? {};
    if (scopes.length > 0 || Object.keys(annotations).length > 0) {
      allowed = (allowed ?? catalog.toolNames).filter((name) => {
        const def = catalog.get(name)?.def;
        return def !== undefined
          && matchesScopes(def, scopes)
          && matchesAnnotations(def, annotations);
      });
    }

    this.tools = allowed && new Set(allowed);
    this.flags = flags.length > 0 || levels.length > 0
      ? new Set(flags)
      : undefined;
    // A dynamic flag without a level allows every level.
    this.levels = new Set(anyLevel ? DYNAMIC_LEVELS : levels);
    this.features = parseFeatures(options.features ?? []);
    this.forcedLevel = options.forcedLevel;
  }

  // Narrows a request's selection to what this policy allows.
  apply(request: ResolvedSelection): ResolvedSelection {
    const requested = this.forcedLevel ? request : this.fallBack(request);
    if (!this.forcedLevel) this.checkMode(requested);

    const allowed = this.tools;
    const keep = (names: string[]) =>
      allowed ? names.filter((name) => allowed.has(name)) : names;
    const tools = keep(requested.tools);
    const named = this.forcedLevel ? [] : keep(requested.named);
    const features = requested.features.filter((f) => this.allows(f));
    const dynamic = this.forcedLevel ? tools : keep(requested.dynamic);
    // Dynamic mode is not served when all of its tools were removed.
    const mode = this.forcedLevel
      ? "dynamic"
      : requested.mode === "dynamic" && dynamic.length === 0
      ? "named"
      : requested.mode;
    // A number in the request wins over the operator's, which wins over the default.
    const asked = this.allows(INLINE_SCHEMAS_FLAG) ? requested.inlineSchemas : undefined;
    const forced = inlineSchemasOf(this.features).inlineSchemas;
    const inlineSchemas = requested.bareInlineSchemas ? forced ?? asked : asked ?? forced;

    return {
      mode,
      level: this.forcedLevel ?? requested.level,
      tools,
      named,
      dynamic,
      public: requested.public && this.allows(PUBLIC_FLAG),
      format: requested.format,
      features: [...new Set([...features, ...this.features.flags])],
      ...(inlineSchemas !== undefined ? { inlineSchemas } : {}),
      ...(requested.quality ? { quality: requested.quality } : {}),
    };
  }

  // Serves a preset's dynamic part at a level the limit allows, or not at all.
  private fallBack(requested: ResolvedSelection): ResolvedSelection {
    const { mode, level, presetDynamic } = requested;
    if (mode !== "dynamic" || !presetDynamic) return requested;
    if (!this.flags || this.levels.has(level)) return requested;

    const [allowed] = this.levels;
    if (allowed) return { ...requested, level: allowed };
    return {
      ...requested,
      mode: "named",
      tools: requested.named,
      dynamic: [],
    };
  }

  private allows(flag: string): boolean {
    return !this.flags || this.flags.has(flag);
  }

  // Refuses a mode, or a dynamic level, that the limit does not name.
  private checkMode({ mode, level }: ResolvedSelection): void {
    if (mode === "named" || !this.flags) return;
    if (mode === "dynamic" ? this.levels.has(level) : this.flags.has(mode)) {
      return;
    }

    const valid = [
      "named",
      ...[...this.levels].map((l) => `dynamic:${l}`),
      ...[...this.flags].filter((flag) => flag === "code"),
    ];
    throw new SelectionError(
      "mode_not_available",
      `Mode "${
        mode === "dynamic" ? `dynamic:${level}` : mode
      }" is not allowed on this server.`,
      valid,
    );
  }
}

// Same rule the server applies to named tools: every scope of the tool is allowed.
function matchesScopes(def: AnyToolDefinition, allowed: MCPScope[]): boolean {
  if (allowed.length === 0) return true;
  const scopes = def.scopes ?? [];
  return scopes.length > 0 && scopes.every((s) => allowed.includes(s));
}

// Same rule the server applies to named tools: each hint in the filter matches.
function matchesAnnotations(
  def: AnyToolDefinition,
  filter: MCPToolAnnotationFilter,
): boolean {
  const hints = Object.keys(filter) as (keyof MCPToolAnnotationFilter)[];
  return hints.every((hint) =>
    filter[hint] === undefined || def.annotations[hint] === filter[hint]
  );
}
