import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { buildHomePage, scriptJSON } from "../../scripts/home-page.mts";
import { fillPage } from "../../src/home/index.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const manifest = buildManifest(ToolCatalog.load(), version);
const built = await buildHomePage(manifest);
const page = fillPage(built, { surface: "local" });

// The text of every <script> element, with its type attribute.
const scripts = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
  .map((m) => ({ type: m[1]!.match(/type="([^"]+)"/)?.[1], id: m[1]!.match(/id="([^"]+)"/)?.[1], text: m[2]! }));

describe("home page", () => {
  test("one script runs; the manifest and config are data", () => {
    expect(scripts.filter((s) => s.type === undefined)).toHaveLength(1);
    expect(scripts.map((s) => s.id ?? s.type ?? "script")).toEqual(["home-manifest", "home-config", "script"]);
  });

  test("the manifest is the package's", () => {
    const inlined = JSON.parse(scripts.find((s) => s.id === "home-manifest")!.text);
    expect(inlined.version).toBe(version);
    expect(inlined.tools).toHaveLength(manifest.tools.length);
  });

  test("the config is filled in", () => {
    expect(JSON.parse(scripts.find((s) => s.id === "home-config")!.text)).toEqual({ surface: "local" });
    expect(page).not.toContain("__HOME_");
    expect(built.split("__HOME_CONFIG__")).toHaveLength(2);
    expect(fillPage(built, { surface: "app" })).toContain('id="home-config">{"surface":"app"}<');
  });

  test("the service version is passed only when set", () => {
    expect(fillPage(built, { surface: "hosted", serviceVersion: "1.2.0" })).toContain('id="home-config">{"surface":"hosted","serviceVersion":"1.2.0"}<');
    expect(fillPage(built, { surface: "hosted" })).toContain('id="home-config">{"surface":"hosted"}<');
  });

  test("nothing from the prototype or other hosts", () => {
    for (const s of ["localhost:3000", "localhost:2719", "../../esm", "fonts.googleapis", "Preview as", "data-server"]) {
      expect(page).not.toContain(s);
    }
    expect(page).not.toMatch(/<script[^>]*\bsrc=|<link[^>]*\bhref="https?:/);
  });

  test("the style of the level steps leaves the install steps alone", () => {
    expect(page).toContain('<ol class="steps">');
    expect(page).toContain(".steps[data-steps] {");
    expect(page).not.toMatch(/^\s*\.steps \{/m);
  });

  test("the bundled script has no imports left", () => {
    const code = scripts.find((s) => s.type === undefined)!.text;
    expect(code).not.toMatch(/\bimport\s*[{(]|\bexport\s*{/);
  });
});

describe("scriptJSON", () => {
  test("cannot close the script element", () => {
    const text = scriptJSON({ a: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual({ a: "</script><script>alert(1)</script>" });
  });
});
