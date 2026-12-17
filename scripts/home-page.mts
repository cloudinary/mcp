/// <reference types="bun-types" />

// Builds the home page: src/home/page.html with the manifest and the bundled page script inlined.

import { build } from "bun";
import { readFile } from "node:fs/promises";

// JSON that cannot end the <script> element it sits in.
export const scriptJSON = (value: unknown) =>
  JSON.stringify(value).replaceAll("<", "\\u003c");

export async function buildHomePage(manifest: unknown): Promise<string> {
  const out = await build({
    entrypoints: ["./src/home/page.js"],
    target: "browser",
    format: "iife",
    minify: true,
    throw: true,
  });
  const script = (await out.outputs[0]!.text()).replaceAll("</script", "<\\/script");
  const template = await readFile("src/home/page.html", "utf8");
  return template
    .replace("__HOME_MANIFEST__", () => scriptJSON(manifest))
    .replace("__HOME_SCRIPT__", () => script);
}
