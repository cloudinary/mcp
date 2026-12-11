import { describe, expect, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import {
  formatResult,
  withFormat,
} from "../../src/mcp-server/selection/format.ts";

function json(value: unknown, indent?: number): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, indent) }] };
}

function textOf(result: CallToolResult): string {
  const [item] = result.content;
  if (item?.type !== "text") throw new Error("expected text");
  return item.text;
}

const assets = {
  total_count: 2,
  next_cursor: "abc",
  resources: [
    {
      public_id: "a,b",
      tags: ["x", "y"],
      context: { custom: { alt: 'say "hi"' } },
      bytes: 10,
    },
    { public_id: "c", bytes: 20, folder: null, note: "line\nbreak" },
  ],
};

describe("csv", () => {
  test("rows come from the longest array; the rest becomes # lines", () => {
    expect(textOf(formatResult(json(assets), "csv"))).toBe([
      "# total_count: 2",
      "# next_cursor: abc",
      "# resources: 2 rows",
      "public_id,tags,context.custom.alt,bytes,folder,note",
      '"a,b",x;y,"say ""hi""",10,,',
      'c,,,20,,"line\nbreak"',
    ].join("\n"));
  });

  test("a bare array and scalar rows", () => {
    expect(textOf(formatResult(json([{ a: 1 }, { b: 2 }]), "csv"))).toBe(
      "# rows: 2 rows\na,b\n1,\n,2",
    );
    expect(textOf(formatResult(json({ tags: ["x", "y"] }), "csv"))).toBe(
      "# tags: 2 rows\nvalue\nx\ny",
    );
  });

  test("an empty list keeps its other fields", () => {
    expect(textOf(formatResult(json({ resources: [], total_count: 0 }), "csv")))
      .toBe("# total_count: 0\n# resources: 0 rows");
  });

  test("results that are not a JSON list are left alone", () => {
    const cases: CallToolResult[] = [
      json({ public_id: "a" }),
      json("text"),
      { content: [{ type: "text", text: "not json" }] },
      { ...json(assets), isError: true },
      { content: [...json(assets).content, ...json(assets).content] },
      { content: [{ type: "image", data: "", mimeType: "image/png" }] },
    ];
    for (const result of cases) {
      expect(formatResult(result, "csv")).toBe(result);
    }
  });

  test("json leaves a list alone", () => {
    const result = json(assets);
    expect(formatResult(result, "json")).toBe(result);
  });
});

describe("auto", () => {
  const row = (i: number) => ({
    public_id: `folder/asset-${i}`,
    format: "jpg",
    resource_type: "image",
    bytes: 1000 + i,
  });
  const rows = (count: number) => Array.from({ length: count }, (_, i) => row(i));

  test("a large flat list becomes csv", () => {
    const result = json({ resources: rows(50) }, 2);
    const formatted = textOf(formatResult(result, "auto"));
    expect(formatted.startsWith("# resources: 50 rows\npublic_id,")).toBe(true);
    expect(formatted.length).toBeLessThan(textOf(result).length * 0.7);
  });

  test("a small list stays json", () => {
    const result = json({ resources: rows(4) }, 2);
    expect(formatResult(result, "auto")).toBe(result);
  });

  test("a list that csv does not shrink enough stays json", () => {
    const wide = Array.from({ length: 10 }, (_, i) => ({
      [`only_in_row_${i}`]: "x".repeat(300),
    }));
    const result = json({ resources: wide });
    expect(textOf(result).length).toBeGreaterThan(2000);
    expect(formatResult(result, "auto")).toBe(result);
  });
});

describe("withFormat", () => {
  const catalog = ToolCatalog.load();
  const def = (name: string) => catalog.get(name)!.def;

  test("only list and search tools are wrapped", () => {
    for (const name of ["list-images", "search-assets", "search-folders"]) {
      expect(withFormat(def(name), "csv")).not.toBe(def(name));
    }
    for (const name of ["get-asset-details", "upload-asset", "visual-search-assets"]) {
      expect(withFormat(def(name), "csv")).toBe(def(name));
    }
  });

  test("json wraps nothing", () => {
    expect(withFormat(def("list-images"), "json")).toBe(def("list-images"));
  });

  test("a wrapped tool returns csv and keeps its definition", async () => {
    const original = def("list-tags");
    const stub = { ...original, tool: async () => json({ tags: ["x", "y"] }) };
    const wrapped = withFormat(stub, "csv");
    expect(wrapped.name).toBe(original.name);
    expect(wrapped.annotations).toBe(original.annotations);
    const run = wrapped.tool as () => Promise<CallToolResult>;
    expect(textOf(await run())).toBe("# tags: 2 rows\nvalue\nx\ny");
  });
});
