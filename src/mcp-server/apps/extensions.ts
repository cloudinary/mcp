/*
 * Registers MCP App UI resource templates (gallery, details, upload) on the
 * server. Each template handles all per-tool variants and bakes the tool name
 * into the served HTML so the app knows which tool it represents — without
 * relying on _meta surviving the host's tool-result pipeline.
 *
 * Each registration is gated on the set of enabled apps so users can opt in
 * per app via --mcp-apps or CLOUDINARY_MCP_APPS.
 */

import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Register } from "../extensions.js";
import { getAssetGalleryHtml } from "./asset-gallery-app.js";
import { getAssetDetailsHtml } from "./asset-details-app.js";
import { getAssetUploadHtml } from "./asset-upload-app.js";
import { getMcpConfigHtml } from "./mcp-config-app.js";
import type { McpApp } from "./config.js";
import { appRoutingOf, getRouterHtml, injectAppCalls, ROUTER_URI_TEMPLATE, routerUri } from "./router.js";
import { appUri, appUriTemplate, MCP_APP_MIME_TYPE } from "./uri.js";

const CSP_RESOURCE_DOMAINS = [
  "https://res.cloudinary.com",
  "https://*.cloudinary.com",
];

type AppSpec = {
  app: McpApp;
  name: string;
  description: string;
  tools: readonly { tool: string; title: string }[];
  render: (toolName?: string) => string;
  // Part of the server's own configuration, not shown as a feature.
  internal?: boolean;
};

const APP_SPECS: readonly AppSpec[] = [
  {
    app: "asset-gallery",
    name: "Asset Gallery",
    description: "Browse images, videos and files as a grid, right in the chat",
    tools: [
      { tool: "list-images", title: "Browse Images" },
      { tool: "list-videos", title: "Browse Videos" },
      { tool: "list-files", title: "Browse Files" },
      { tool: "search-assets", title: "Search Assets" },
    ],
    render: getAssetGalleryHtml,
  },
  {
    app: "asset-details",
    name: "Asset Details",
    description: "See one asset with its preview, metadata and tags",
    tools: [{ tool: "get-asset-details", title: "Asset Details" }],
    render: getAssetDetailsHtml,
  },
  {
    app: "asset-upload",
    name: "Asset Upload",
    description: "Pick a file or URL, set options, and upload without leaving the chat",
    tools: [{ tool: "upload-asset", title: "Upload Asset" }],
    render: getAssetUploadHtml,
  },
  {
    app: "mcp-config",
    name: "MCP Configuration",
    description:
      "Interactive tool picker: choose the tools a connection serves and copy its URL or client configuration",
    tools: [{ tool: "configure-mcp", title: "Configure MCP" }],
    render: getMcpConfigHtml,
    internal: true,
  },
];

// Each app users see as a feature, with the tools it is shown for, without its page.
export const APP_INFO = APP_SPECS.filter((s) => !s.internal).map(({ app, name, description, tools }) => ({
  app,
  name,
  description,
  tools: tools.map((t) => t.tool),
}));

function appResourceContent(uri: URL, html: string) {
  return {
    contents: [{
      uri: uri.toString(),
      mimeType: MCP_APP_MIME_TYPE,
      text: html,
      _meta: {
        ui: {
          csp: { resourceDomains: CSP_RESOURCE_DOMAINS },
          permissions: { clipboardWrite: {} },
        },
      },
      // deno-lint-ignore no-explicit-any
    } as any],
  };
}

// The app of each tool that has one.
export const APP_OF_TOOL: Readonly<Record<string, McpApp>> = Object.fromEntries(
  APP_SPECS.flatMap((spec) => spec.tools.map(({ tool }) => [tool, spec.app])),
);

export function registerAppResources(
  register: Register,
  enabledApps: Set<McpApp>,
  server?: object,
): void {
  // The router of each dynamic executor that can run a tool with an app.
  if (enabledApps.size > 0) {
    register.resourceTemplate({
      name: "Cloudinary Apps",
      description: "Shows the app of a tool run through the dynamic tools",
      metadata: { mimeType: MCP_APP_MIME_TYPE },
      resource: new ResourceTemplate(ROUTER_URI_TEMPLATE, {
        list: async () => ({
          resources: Object.keys(appRoutingOf(server)?.routers ?? {}).map((executor) => ({
            uri: routerUri(executor),
            name: "Cloudinary Apps",
            mimeType: MCP_APP_MIME_TYPE,
          })),
        }),
      }),
      scopes: [],
      read: async (_client, uri, vars, _extra) => {
        const routing = appRoutingOf(server);
        const tools = routing?.routers[String(vars["executor"] ?? "")] ?? {};
        const render = (app: McpApp) =>
          injectAppCalls(APP_SPECS.find((spec) => spec.app === app)!.render(), routing);
        return appResourceContent(uri, getRouterHtml(tools, render));
      },
    });
  }

  for (const spec of APP_SPECS) {
    if (!enabledApps.has(spec.app)) continue;

    register.resourceTemplate({
      name: spec.name,
      description: spec.description,
      metadata: { mimeType: MCP_APP_MIME_TYPE },
      resource: new ResourceTemplate(appUriTemplate(spec.app), {
        list: async () => ({
          resources: spec.tools.map(({ tool, title }) => ({
            uri: appUri(spec.app, tool),
            name: title,
            mimeType: MCP_APP_MIME_TYPE,
          })),
        }),
      }),
      scopes: [],
      read: async (_client, uri, vars, _extra) => {
        const tool = String(vars["tool"] ?? "");
        return appResourceContent(uri, injectAppCalls(spec.render(tool || undefined), appRoutingOf(server)));
      },
    });
  }
}
