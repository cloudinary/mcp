import { expect, test } from "bun:test";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { buildManifest } from "../../src/mcp-server/selection/manifest.ts";
import { MCP_APPS } from "../../src/mcp-server/apps/config.ts";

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
    expect(tool.sizes.low[0]).toBeGreaterThan(0);
    expect(tool.sizes.low[1]).toBeLessThanOrEqual(tool.sizes.max[1]);
  }
});

test("is plain JSON", () => {
  expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
});

test("names the apps, and the skills it is given", () => {
  expect(manifest.apps.map((a) => a.app)).toEqual(MCP_APPS.filter((a) => a !== "mcp-config"));
  for (const a of manifest.apps) {
    expect(a.name).not.toBe("");
    expect(a.description).not.toBe("");
    expect(a.tools.every((t) => catalog.toolNames.includes(t))).toBe(true);
  }
  expect(manifest.skills).toEqual([]);
  const skill = { name: "cloudinary-docs", title: "Documentation", summary: "Looks things up.", files: 1 };
  expect(buildManifest(catalog, "0.0.0", [skill]).skills).toEqual([skill]);
});
