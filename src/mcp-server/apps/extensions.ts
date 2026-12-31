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
import type { CloudinaryCore } from "../../core.js";
import { ownApiOrigin, PRODUCTION_API_ORIGINS } from "../apiBase.js";
import {
  ANALYTICS_ORIGIN,
  type AppTelemetry,
  configuredCloudName,
  injectCloudName,
  injectTelemetry,
  resolveAppTelemetry,
} from "./telemetry.js";
import { UPLOAD_FROM_DEVICE_TOOL } from "./upload-from-device.js";
import { appRoutingOf, getRouterHtml, injectAppCalls, ROUTER_URI_TEMPLATE, routerUri } from "./router.js";
import { appUri, appUriTemplate, MCP_APP_MIME_TYPE } from "./uri.js";

// Exact hosts, not *.cloudinary.com. resourceDomains also covers scripts and
// styles, and res.cloudinary.com serves customer uploads, so a wildcard
// would let a script load from any cloud.
// - res.cloudinary.com: the shared CDN that delivers most assets.
// - <cloud_name>-res.cloudinary.com: the delivery host of an account with a
//   private CDN distribution.
// A custom delivery hostname (CNAME) is not listed. The apps load its media
// from the shared CDN instead (loadableUrl in app-shared.ts).
const SHARED_DELIVERY_ORIGIN = "https://res.cloudinary.com";

export function cspResourceDomains(cloudName: string | undefined): string[] {
  const name = (cloudName ?? "").trim().toLowerCase();
  // A cloud name that is not a valid hostname label adds no host.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/.test(name)) {
    return [SHARED_DELIVERY_ORIGIN];
  }
  return [SHARED_DELIVERY_ORIGIN, `https://${name}-res.cloudinary.com`];
}

type AppSpec = {
  app: McpApp;
  name: string;
  description: string;
  tools: readonly { tool: string; title: string }[];
  render: (toolName?: string) => string;
  // True for an app that sends files to the API by itself.
  uploads?: boolean;
  // Part of the server's own configuration, not shown as a feature. It sends no usage analytics.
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
    description: "Pick files on your device and upload them without leaving the chat",
    tools: [
      { tool: "upload-asset", title: "Upload Asset" },
      // The same app, opened as a file picker.
      { tool: UPLOAD_FROM_DEVICE_TOOL, title: "Upload From Device" },
    ],
    render: getAssetUploadHtml,
    // The file picker posts each file straight to the Upload API.
    uploads: true,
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

// The origins a host lets the apps on a page send requests to.
export function cspConnectDomains(apps: readonly McpApp[], telemetryEnabled: boolean, ownApi?: string): string[] {
  const specs = APP_SPECS.filter((spec) => apps.includes(spec.app));
  return [
    ...(telemetryEnabled && specs.some((spec) => !spec.internal) ? [ANALYTICS_ORIGIN] : []),
    ...(specs.some((spec) => spec.uploads) ? [...PRODUCTION_API_ORIGINS, ...(ownApi ? [ownApi] : [])] : []),
  ];
}

// A client is missing when the pages are read before the user signs in.
type MaybeClient = CloudinaryCore | null | undefined;

// The analytics settings of a connection: only an account of the production API is counted.
function telemetryOf(client: MaybeClient): AppTelemetry {
  if (!client || ownApiOrigin(client)) return { enabled: false };
  return resolveAppTelemetry(client._options.cloud_name);
}

// Writes the API's origin into a page as `window.__MCP_API_ORIGIN__`, when it is not a production one.
function injectApiOrigin(html: string, origin: string | undefined): string {
  if (!origin) return html;
  const inject = `<script>window.__MCP_API_ORIGIN__=${JSON.stringify(origin).replace(/</g, "\\u003c")};</script>`;
  return html.replace("</head>", () => `${inject}</head>`);
}

// The page of one app, with what the server knows written into it.
function appHtml(spec: AppSpec, client: MaybeClient, toolName?: string): string {
  const html = spec.render(toolName);
  if (spec.internal) return html;
  return injectCloudName(
    injectTelemetry(injectApiOrigin(html, ownApiOrigin(client)), telemetryOf(client)),
    configuredCloudName(client?._options.cloud_name),
  );
}

function appResourceContent(apps: readonly McpApp[], uri: URL, html: string, client: MaybeClient) {
  const connectDomains = cspConnectDomains(apps, telemetryOf(client).enabled, ownApiOrigin(client));
  return {
    contents: [{
      uri: uri.toString(),
      mimeType: MCP_APP_MIME_TYPE,
      text: html,
      _meta: {
        ui: {
          csp: {
            resourceDomains: cspResourceDomains(configuredCloudName(client?._options.cloud_name)),
            ...(connectDomains.length ? { connectDomains } : {}),
          },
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
      read: async (client, uri, vars, _extra) => {
        const routing = appRoutingOf(server);
        const tools = routing?.routers[String(vars["executor"] ?? "")] ?? {};
        const render = (app: McpApp) =>
          injectAppCalls(appHtml(APP_SPECS.find((spec) => spec.app === app)!, client), routing);
        return appResourceContent([...new Set(Object.values(tools))], uri, getRouterHtml(tools, render), client);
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
      read: async (client, uri, vars, _extra) => {
        const tool = String(vars["tool"] ?? "");
        return appResourceContent([spec.app], uri, injectAppCalls(appHtml(spec, client, tool || undefined), appRoutingOf(server)), client);
      },
    });
  }
}
