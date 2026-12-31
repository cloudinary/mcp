/*
 * Connects the asset apps to a server that serves one request's tool selection.
 */

import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { CloudinaryCore } from "../../core.js";
import { isRemoteMCP } from "../../hooks/runtimeMode.js";
import type { ConsoleLogger } from "../console-logger.js";
import type { AnyToolDefinition } from "../selection/catalog.js";
import { type MCPServerContext, mcpServerContext } from "../shared.js";
import type { ToolDefinition } from "../tools.js";
import { APP_ONLY_META, attachAppOnlyGuard } from "./app-only-guard.js";
import { ARCHIVE_DOWNLOAD_TOOL, archiveDownloadTool } from "./archive-download.js";
import { enabledAppUriPrefixes, type McpApp } from "./config.js";
import { APP_OF_TOOL } from "./extensions.js";
import { attachUploadRoutes } from "./local-file-guard.js";
import { attachReplyGuidance } from "./next-steps.js";
import { attachPicker } from "./picker.js";
import type { AppRouting } from "./router.js";
import { SIGNED_THUMBNAILS_TOOL, tool$getSignedThumbnails } from "./signed-thumbnails.js";
import { shouldForwardToolMeta, withCloudName, withViewId } from "./tool-hooks.js";
import { attachAppShownHint } from "./ui-hint.js";
import { SIGN_UPLOAD_TOOL, UPLOAD_FROM_DEVICE_TOOL } from "./upload-from-device.js";
import type { UploadContext } from "./upload-routes.js";

type Meta = Record<string, unknown> | undefined;
const metaOf = (def: object): Meta => (def as { _meta?: Meta })._meta;

// Removes the file picker's tool from the names.
export function withoutPicker(names: string[]): string[] {
  return names.filter((name) => name !== UPLOAD_FROM_DEVICE_TOOL);
}

// Returns the tool with what its app needs next to the result.
export function withAppResult<D extends AnyToolDefinition>(def: D, apps: readonly McpApp[]): D {
  const meta = metaOf(def), uris = enabledAppUriPrefixes(apps);
  const app = APP_OF_TOOL[def.name];
  if (!app || !apps.includes(app)) return def;
  const run = def.tool as (client: CloudinaryCore, ...rest: unknown[]) => CallToolResult | Promise<CallToolResult>;
  const tool = async (client: CloudinaryCore, ...rest: unknown[]) =>
    withCloudName(meta, uris, client, withViewId(meta, uris, await run(client, ...rest)));
  return { ...def, tool } as D;
}

// True for a tool that the pages of the enabled apps call.
export function isCalledByApp(def: AnyToolDefinition, apps: readonly McpApp[]): boolean {
  if (def.name === SIGN_UPLOAD_TOOL) return apps.includes("asset-upload");
  const app = APP_OF_TOOL[def.name];
  return app !== undefined && apps.includes(app) && !def.annotations.destructiveHint && def.name !== UPLOAD_FROM_DEVICE_TOOL;
}

// Returns a listed tool marked for the model only, unless an app calls it, so a host
// refuses an app's call to a tool that deletes, changes, publishes or generates. Without apps no tool is marked.
export function withVisibility<D extends AnyToolDefinition>(def: D, apps: readonly McpApp[]): D {
  const meta = metaOf(def);
  if (apps.length === 0 || isCalledByApp(def, apps)) return def;
  const kept = shouldForwardToolMeta(meta, enabledAppUriPrefixes(apps)) ? meta : undefined;
  const ui = (kept?.["ui"] ?? {}) as Record<string, unknown>;
  return { ...def, _meta: { ...kept, ui: { ...ui, visibility: ["model"] } } };
}

// Registers a tool only the apps call. It is not in the catalog, so no selection or executor reaches it.
function registerAppTool<A extends z.ZodRawShape>(
  server: McpServer,
  getClient: () => CloudinaryCore,
  def: ToolDefinition<A>,
): void {
  const { name, description, annotations, args, tool } = def as unknown as {
    name: string;
    description: string;
    annotations: ToolDefinition["annotations"];
    args: z.ZodRawShape;
    tool: (client: CloudinaryCore, args: unknown, ctx: MCPServerContext) => Promise<CallToolResult>;
  };
  server.registerTool(
    name,
    { description, annotations, inputSchema: z.object(args), ...APP_ONLY_META },
    async (given, ctx) => tool(getClient(), given, mcpServerContext(ctx)),
  );
}

export type ServedApps = {
  apps: readonly McpApp[];
  // The tools listed by name, and the ones an executor runs.
  named: string[];
  dynamic: string[];
  // Listed tools whose definitions the request asked to shorten.
  shortened: string[];
  // Set on a connection with dynamic tools.
  routing?: AppRouting | undefined;
  // How local files are uploaded on the connection.
  uploads: UploadContext;
  logger: ConsoleLogger;
};

// Adds the apps' own tools, and what the model is told about the apps.
export function attachApps(
  server: McpServer,
  getClient: () => CloudinaryCore,
  { apps, named, dynamic, shortened, routing, uploads, logger }: ServedApps,
): void {
  const served = new Set([...named, ...dynamic]);
  const opens = (app: McpApp) =>
    apps.includes(app) && [...served].some((name) => APP_OF_TOOL[name] === app);
  const appTools: string[] = [];

  // Signs previews of authenticated assets. Only a local server has the API secret.
  if (!isRemoteMCP() && (opens("asset-gallery") || opens("asset-details") || opens("asset-upload"))) {
    registerAppTool(server, getClient, tool$getSignedThumbnails);
    appTools.push(SIGNED_THUMBNAILS_TOOL);
  }
  // Can store a ZIP in the account, so it follows the tool that does the same.
  if (opens("asset-gallery") && served.has("generate-archive")) {
    registerAppTool(server, getClient, archiveDownloadTool(logger));
    appTools.push(ARCHIVE_DOWNLOAD_TOOL);
  }
  if (routing) for (const name of appTools) routing.calls[name] = {};
  attachAppOnlyGuard(server, new Set(appTools));

  const viewTools = new Set(viewToolsOf(named, apps));
  attachAppShownHint(server, viewTools, routing?.routers);
  attachReplyGuidance(server, viewTools, new Set(shortened));
  attachPicker(uploads);
  attachUploadRoutes(uploads);
}

// The listed asset tools whose result opens in an app.
export function viewToolsOf(named: string[], apps: readonly McpApp[]): string[] {
  return named.filter((name) => {
    const app = APP_OF_TOOL[name];
    return app !== undefined && app !== "mcp-config" && apps.includes(app);
  });
}
