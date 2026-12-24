/*
 * The same selection as a path, a query string and request headers.
 */

import { resolve, type SelectionManifest } from "./browser.js";

export type RequestForms = {
  // Query string for the bare /mcp URL, starting with "?".
  query: string;
  // Headers for the bare /mcp URL.
  headers: Record<string, string>;
};

const HEADER_PREFIX = "cloudinary-";
const HEADER_NAMES: Record<string, string> = { mode: "mcp-mode" };
const MODE_FLAGS = /^(dynamic(:\d)?|public)$/;

// Plain parameters for a selection, or undefined when one of its components has no plain form.
function plainParams(selection: string): Record<string, string> | undefined {
  const params: Record<string, string[]> = {};
  const add = (name: string, ...values: string[]) => (params[name] ??= []).push(...values);
  for (const comp of selection.split("/").filter(Boolean)) {
    const items = comp.split(",");
    if (items.every((i) => /^(x_|-)./.test(i))) {
      add("exclude", ...items.map((i) => i.replace(/^(x_|-)/, "")));
      continue;
    }
    if (items.length !== 1) return undefined;
    const item = items[0]!;
    if (item === "readonly") add("readonly", "true");
    else if (item.startsWith("fl_")) {
      for (const flag of item.slice(3).split(".")) add(MODE_FLAGS.test(flag) ? "mode" : "features", flag);
    } else if (item.startsWith("f_")) add("format", item.slice(2));
    else if (item.startsWith("q_")) add("quality", item.slice(2));
    else if (item.startsWith("t_")) add("preset", item.slice(2));
    else if (item.startsWith("m_")) add("modules", item.slice(2));
    else if (item.startsWith("op_")) add("tools", item.slice(3));
    else if (/^[\w:-]+$/.test(item)) add("preset", item);
    else return undefined;
  }
  return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v.join(",")]));
}

const headersOf = (params: Record<string, string>) =>
  Object.fromEntries(Object.entries(params).map(([k, v]) => [HEADER_PREFIX + (HEADER_NAMES[k] ?? k), v]));

const queryOf = (params: Record<string, string>) =>
  "?" + Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v).replaceAll("%2C", ",").replaceAll("%3A", ":").replaceAll("%2F", "/")}`).join("&");

// The selection of a /mcp path as a query string and as headers, both checked to serve what the path serves; undefined for the bare /mcp.
export function requestForms(manifest: SelectionManifest, path: string): RequestForms | undefined {
  const selection = path.replace(/^\/mcp\/?/, "");
  if (!selection) return undefined;
  const want = JSON.stringify(resolve(manifest, path));
  const same = (forms: RequestForms) =>
    JSON.stringify(resolve(manifest, "/mcp" + forms.query)) === want
    && JSON.stringify(resolve(manifest, "/mcp", forms.headers)) === want;
  const plain = plainParams(selection);
  if (plain) {
    const forms = { query: queryOf(plain), headers: headersOf(plain) };
    try {
      if (same(forms)) return forms;
    } catch {
      // Fall back to the full syntax.
    }
  }
  return { query: queryOf({ select: selection }), headers: headersOf({ select: selection }) };
}
