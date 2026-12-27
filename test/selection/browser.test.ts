import { beforeAll, describe, expect, test } from "bun:test";
import { build } from "bun";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  resolve,
  type SelectionManifest,
} from "../../src/mcp-server/selection/browser.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { SelectionError } from "../../src/mcp-server/selection/errors.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import { Selection } from "../../src/mcp-server/selection/selection.ts";

const catalog = ToolCatalog.load();
// Through JSON, as a page receives it.
const manifest: SelectionManifest = JSON.parse(
  JSON.stringify(buildManifest(catalog, "0.0.0")),
);

type Case = [url: string, headers?: Record<string, string>];
type Outcome = { resolved: unknown } | { error: string };

function outcome(run: () => unknown): Outcome {
  try {
    return { resolved: run() };
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      return { error: String(error.code) };
    }
    throw error;
  }
}

const onServer = ([url, headers = {}]: Case) =>
  outcome(() =>
    Selection.fromRequest(new Request(`http://localhost${url}`, { headers }))
      .resolve(catalog)
  );

// Every server URL written in the guides, valid or not.
const guide = (await Promise.all(
  ["TOOL_SELECTION.md", "DEFINITION_QUALITY.md"].map((file) => readFile(file, "utf8")),
)).join("\n");
const documented: Case[] = [
  ...new Set(
    [...guide.matchAll(/(?<![\w.:])\/mcp(?:[/?][^\s`|)]*)?/g)].map((m) => m[0]),
  ),
].map((url) => [url]);

const withHeaders: Case[] = [
  ["/mcp", { "cloudinary-modules": "video" }],
  ["/mcp", { "cloudinary-readonly": "true" }],
  ["/mcp/all", { "cloudinary-modules": "video" }],
  ["/mcp/core", { "cloudinary-modules": "generation" }],
  ["/mcp/core", { "cloudinary-mcp-mode": "dynamic:1" }],
  ["/mcp", { "cloudinary-select": "core/video,readonly" }],
  ["/mcp", { "cloudinary-modules": "nope" }],
];

const cases = [...documented, ...withHeaders];

describe("resolves as the server does", () => {
  test("the guide has URLs to check", () => {
    expect(documented.length).toBeGreaterThan(40);
    expect(cases.some((c) => "error" in onServer(c))).toBe(true);
  });

  for (const [url, headers] of cases) {
    test(`${url} ${headers ? JSON.stringify(headers) : ""}`, () => {
      const got = outcome(() => resolve(manifest, url, headers));
      expect(got).toEqual(onServer([url, headers]));
    });
  }

  test("raises SelectionError", () => {
    expect(() => resolve(manifest, "/mcp/nope")).toThrow(SelectionError);
  });
});

describe("browser bundle", () => {
  let file = "";

  beforeAll(async () => {
    const outdir = await mkdtemp(join(tmpdir(), "selection-browser-"));
    await build({
      entrypoints: ["./src/mcp-server/selection/browser.ts"],
      outdir,
      naming: "selection-browser.js",
      target: "browser",
      format: "esm",
      throw: true,
    });
    file = join(outdir, "selection-browser.js");
  });

  test("imports nothing", async () => {
    const code = await readFile(file, "utf8");
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/\brequire\(|node:|process\.|zod/);
  });

  test("resolves a selection", async () => {
    const bundle = await import(file);
    for (const c of cases) {
      const got = outcome(() => bundle.resolve(manifest, c[0], c[1]));
      expect(got).toEqual(onServer(c));
    }
  });
});
