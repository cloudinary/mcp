/*
 * Tool selection for a web page: resolves a selection against the manifest
 * written at build time, with the parser the server uses.
 */

import { Catalog, type Tier, type ToolInfo } from "./catalog-core.js";
import { type Quality, type ResolvedSelection, Selection } from "./selection.js";

export { matchesName } from "./names.js";
export { SelectionError, type SelectionErrorCode } from "./errors.js";
export {
  DEFAULT_INLINE_SCHEMAS,
  describedQuality,
  hasDescription,
  levelOf,
  LEVELS,
  QUALITIES,
  type Quality,
  qualityOf,
  qualityText,
  qualityValue,
  type ResolvedSelection,
} from "./selection.js";
export {
  type BuilderState,
  type BuiltPath,
  buildPath,
  type Component,
  type ComponentKind,
  isBlocked,
  pathOf,
  qualityByModule,
  stateOf,
} from "./builder.js";
export {
  type Client,
  type ClientId,
  clients,
  type InstallInput,
  KEY_URL,
  mcpbUrl,
  PACKAGE,
  SERVER_NAME,
  serveCommand,
  shellQuote,
} from "./install.js";
export { type RequestForms, requestForms } from "./request-forms.js";

export type ManifestTool = {
  name: string;
  title: string;
  // First paragraph of the description.
  summary: string;
  module: string;
  subModule: string;
  tier: Tier;
  parameters: string[];
  // Length of the description and of the input schema as JSON, at each level.
  sizes: Record<Quality, [description: number, inputSchema: number]>;
};

export type SelectionManifest = {
  version: string;
  // In catalog order.
  tools: ManifestTool[];
  modules: Record<string, Record<string, string[]>>;
  presets: Record<string, string[] | string>;
  aliases: Record<string, string>;
  flags: string[];
  formats: string[];
  dynamicLevels: number[];
  defaultPreset: string;
  // MCP Apps the server can show, with the tools each is shown for.
  apps: { app: string; name: string; description: string; tools: string[] }[];
  // Skills the server serves.
  skills: { name: string; title: string; version?: string; summary: string; files: number; url?: string }[];
};

const catalogs = new WeakMap<SelectionManifest, Catalog>();

// Builds the catalog of a manifest, once per manifest.
export function catalogFrom(manifest: SelectionManifest): Catalog {
  let catalog = catalogs.get(manifest);
  if (!catalog) {
    const defs = new Map<string, ToolInfo>(manifest.tools.map((tool) => [
      tool.name,
      {
        name: tool.name,
        parameters: tool.parameters,
        annotations: {
          readOnlyHint: tool.tier === "read",
          destructiveHint: tool.tier === "destructive",
        },
      },
    ]));
    catalog = new Catalog(
      defs,
      manifest.modules,
      manifest.presets,
      manifest.aliases,
    );
    catalogs.set(manifest, catalog);
  }
  return catalog;
}

// Resolves a server URL or path ("/mcp/core?modules=video") and optional headers.
export function resolve(
  manifest: SelectionManifest,
  url: string,
  headers: Record<string, string> = {},
): ResolvedSelection {
  return parse(url, headers).resolve(catalogFrom(manifest));
}

// Reads the components of a server URL or path; their names are not checked.
export function parse(url: string, headers: Record<string, string> = {}): Selection {
  return Selection.fromRequest(new Request(new URL(url, "http://localhost"), { headers }));
}
