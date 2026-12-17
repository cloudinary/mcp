/*
 * The home page at "/": choose tools, see their cost, and add the server to a client.
 */

import { readFileSync } from "node:fs";
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from "express";

export type HomeConfig = {
  // Local: clients start the package on the user's machine. Hosted: clients connect to this server's URL. App: inside a chat client, set by the tool result.
  surface: "hosted" | "local" | "app";
  // Version of the service that hosts the package; hosted only.
  serviceVersion?: string;
};

const CONFIG = "__HOME_CONFIG__";

// The built page with its config filled in.
export function fillPage(page: string, config: HomeConfig): string {
  const json = JSON.stringify({ surface: config.surface, ...(config.serviceVersion ? { serviceVersion: config.serviceVersion } : {}) }).replaceAll("<", "\\u003c");
  return page.replace(CONFIG, () => json);
}

// Where esm/home.html is, from esm/home/index.js, the bin/mcp-server.js bundle, or src/home/index.ts.
const PAGE_PATHS = ["../home.html", "../esm/home.html", "../../esm/home.html"];

let page: string | undefined;

function readPage(): string {
  for (const path of PAGE_PATHS) {
    try {
      return readFileSync(new URL(path, import.meta.url), "utf8");
    } catch {
      // Try the next location.
    }
  }
  throw new Error("The home page is not built: the build writes esm/home.html.");
}

// The built page with this server's config.
export function renderHome(config: HomeConfig): string {
  page ??= readPage();
  return fillPage(page, config);
}

// Express handler for "/" on the local package.
export function homeExpress(_req: ExpressRequest, res: ExpressResponse) {
  res.type("html").send(renderHome({ surface: "local" }));
}
