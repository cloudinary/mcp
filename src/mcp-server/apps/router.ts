/*
 * The router app: shown for a dynamic executor, it loads the app of the tool the executor runs.
 */

import { nameKey, withoutClientPrefix } from "../selection/names.js";
import type { McpApp } from "./config.js";

const ROOT = "ui://cloudinary/router";

// How an app calls a tool: by name, or through an executor.
export type AppCall = { via?: string; single?: boolean };

// What a connection's apps need to know about its tools.
export type AppRouting = {
  // Every tool the connection serves, and how to call it.
  calls: Record<string, AppCall>;
  // Executor -> the tools with an app it can run, and each tool's app.
  routers: Record<string, Record<string, McpApp>>;
};

const routings = new WeakMap<object, AppRouting>();

export function setAppRouting(server: object, routing: AppRouting): void {
  routings.set(server, routing);
}

export function appRoutingOf(server: object | undefined): AppRouting | undefined {
  return server ? routings.get(server) : undefined;
}

export function routerUri(executor: string): string {
  return `${ROOT}/${executor}.html`;
}

export const ROUTER_URI_TEMPLATE = `${ROOT}/{executor}.html`;

// JSON that is safe inside a script element.
const inScript = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

// Makes the call map available to an app's page.
export function injectAppCalls(html: string, routing: AppRouting | undefined): string {
  if (!routing) return html;
  return html.replace("</head>", () => `<script>window.__MCP_CALLS__=${inScript(routing.calls)};</script></head>`);
}

const ROUTER_JS = /* js */ `
(function() {
  var id = 1, init = null;
  var post = function(m) { window.parent.postMessage(m, "*"); };
  // The tool an executor call runs, and its arguments.
  var inner = function(args) {
    if (!args || typeof args.name !== "string") return null;
    if (args.action !== undefined && args.action !== "execute") return null;
    return { name: args.name, arguments: args.arguments || {} };
  };
  // The tool a name stands for, matched as the executors do.
  var servedName = function(given) {
    var key = ${nameKey}, withoutPrefix = ${withoutClientPrefix};
    var find = function(k) { return Object.keys(TOOLS).find(function(n) { return key(n) === k; }); };
    return find(key(given)) || find(key(withoutPrefix(given)));
  };
  var open = function(call, input) {
    var name = servedName(call.name);
    var app = TOOLS[name];
    if (!app || !PAGES[app]) return;
    window.__MCP_TOOL_NAME__ = name;
    window.__MCP_ROUTED__ = {
      init: init,
      messages: [{ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: Object.assign({}, input, { arguments: call.arguments }) }],
    };
    // Keeps what the host sends until the app listens.
    var keep = "<script>addEventListener('message',function(e){var r=window.__MCP_ROUTED__;if(e.source===window.parent&&r&&r.messages&&e.data&&e.data.jsonrpc==='2.0')r.messages.push(e.data);});</" + "script>";
    document.open();
    document.write(PAGES[app].replace("<head>", "<head>" + keep));
    document.close();
  };
  window.addEventListener("message", function(e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.jsonrpc !== "2.0") return;
    if (m.id === 1 && !init) {
      init = m.result || {};
      post({ jsonrpc: "2.0", method: "ui/notifications/initialized" });
      post({ jsonrpc: "2.0", method: "ui/notifications/size-changed", params: { height: 0 } });
    } else if (m.method === "ui/notifications/tool-input") {
      var call = inner(m.params && m.params.arguments);
      if (call) open(call, m.params);
    }
  });
  post({ jsonrpc: "2.0", id: id, method: "ui/initialize", params: { protocolVersion: "2026-01-26", appInfo: { name: "Cloudinary", version: "1.0.0" }, appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] } } });
})();
`;

// The router page of an executor: the pages of its apps, opened once the tool is known.
export function getRouterHtml(
  tools: Record<string, McpApp>,
  render: (app: McpApp) => string,
): string {
  const pages = Object.fromEntries([...new Set(Object.values(tools))].map((app) => [app, render(app)]));
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style></head><body><script>var TOOLS=${inScript(tools)};var PAGES=${inScript(pages)};${ROUTER_JS}</script></body></html>`;
}
