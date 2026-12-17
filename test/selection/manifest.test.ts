import { expect, test } from "bun:test";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";

const catalog = ToolCatalog.load();
const manifest = buildManifest(catalog, "0.0.0");

test("lists every tool once, in catalog order", () => {
  expect(manifest.tools.map((tool) => tool.name)).toEqual(catalog.toolNames);
});

test("gives each tool its sub-module and tier", () => {
  for (const tool of manifest.tools) {
    const entry = catalog.get(tool.name)!;
    expect(entry.subModules).toEqual([`${tool.module}:${tool.subModule}`]);
    expect(tool.tier).toBe(entry.tier);
    expect(tool.title).not.toBe("");
    expect(tool.summary).not.toBe("");
    expect(tool.schemaChars).toBeGreaterThan(0);
  }
});

test("is plain JSON", () => {
  expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
});
