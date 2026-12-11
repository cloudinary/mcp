import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import * as z from "zod";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";

// What clients and selections depend on, per tool. Run with UPDATE_SNAPSHOT=1 after an intended change.
const SNAPSHOT = new URL("./tool-surface.json", import.meta.url);

function hash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
    .slice(0, 16);
}

function surface() {
  const catalog = ToolCatalog.load();
  return Object.fromEntries(
    catalog.toolNames.map((name) => {
      const { def, tier, subModules, presets } = catalog.get(name)!;
      const { title, ...hints } = def.annotations;
      return [name, {
        title,
        tier,
        hints,
        scopes: def.scopes ?? [],
        subModules,
        presets,
        description: hash(def.description),
        input: hash(def.args ? z.toJSONSchema(z.object(def.args), { io: "input", unrepresentable: "any" }) : null),
      }];
    }),
  );
}

test("the tool surface matches the snapshot", () => {
  const current = `${JSON.stringify(surface(), null, 2)}\n`;
  if (process.env["UPDATE_SNAPSHOT"]) {
    writeFileSync(SNAPSHOT, current);
  }
  expect(JSON.parse(current)).toEqual(
    JSON.parse(readFileSync(SNAPSHOT, "utf8")),
  );
});
