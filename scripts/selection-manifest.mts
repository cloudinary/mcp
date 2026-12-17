/// <reference types="bun-types" />

// Writes the selection manifest, the home page and the browser bundle of the selection parser to esm/.

import { build } from "bun";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { ToolCatalog } from "../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../src/mcp-server/selection/manifest.ts";
import { buildHomePage } from "./home-page.mts";
import { loadBundledSkills, loadSkillSources, summarizeSkills } from "../src/mcp-server/skills.ts";

const { version } = JSON.parse(await readFile("package.json", "utf8"));

await mkdir("esm", { recursive: true });
const skills = await summarizeSkills(await loadBundledSkills(), await loadSkillSources());
const manifest = buildManifest(ToolCatalog.load(), version, skills);
await writeFile("esm/selection-manifest.json", JSON.stringify(manifest));
await writeFile("esm/home.html", await buildHomePage(manifest));

await build({
  entrypoints: ["./src/mcp-server/selection/browser.ts"],
  outdir: "./esm",
  naming: "selection-browser.js",
  target: "browser",
  format: "esm",
  minify: true,
  throw: true,
});
