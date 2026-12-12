import { describe, expect, test } from "bun:test";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { OUTPUT_SCHEMAS } from "../../src/mcp-server/selection/output-schemas.gen.ts";
import {
  hasOutputSchema,
  lenientSchema,
  outputSchemaOf,
  structuredResult,
} from "../../src/mcp-server/selection/output.ts";
import { createServerForRequest } from "../../src/mcp-server/selection/server.ts";

const BASE = "http://localhost";

type Registered = Record<string, { outputSchema?: unknown }>;

// Names of the listed tools that declare an output schema for the path.
function declared(path: string): string[] {
  const { server } = createServerForRequest(new Request(`${BASE}${path}`), {
    logger: createConsoleLogger("error"),
  });
  const tools = (server as unknown as { _registeredTools: Registered })
    ._registeredTools;
  return Object.keys(tools).filter((n) => tools[n]?.outputSchema !== undefined);
}

function text(value: string): CallToolResult {
  return { content: [{ type: "text", text: value }] };
}

// A logger that records its warnings.
function recorder() {
  const warnings: Record<string, unknown>[] = [];
  const logger = {
    ...createConsoleLogger("error"),
    warning: (_message: string, data?: Record<string, unknown>) => {
      warnings.push(data ?? {});
    },
  };
  return { logger, warnings };
}

describe("generated output schemas", () => {
  test("every schema has an object root", () => {
    for (const [name, schema] of Object.entries(OUTPUT_SCHEMAS)) {
      expect([name, schema["type"]]).toEqual([name, "object"]);
    }
  });

  test("context and storage keep their types", () => {
    const asset = JSON.stringify(OUTPUT_SCHEMAS["get-asset-details"]);
    expect(asset).toContain('"custom":{"description"');
    expect(asset).not.toContain('"context":{}');
    expect(JSON.stringify(OUTPUT_SCHEMAS["generate-image"])).toContain(
      '"storage_type"',
    );
  });

  test("accepts properties and enum values the schema does not name", async () => {
    const { logger, warnings } = recorder();
    const schema = lenientSchema("tasks-get-status", logger);
    await schema["~standard"].validate({
      data: { task_id: "t1", status: "a_status_added_later" },
      a_property_added_later: true,
    });
    expect(warnings).toEqual([]);
  });

  test("tools that return a file have none", () => {
    expect(OUTPUT_SCHEMAS["download-asset-backup"]).toBeUndefined();
    expect(OUTPUT_SCHEMAS["generate-archive"]).toBeUndefined();
  });
});

describe("output_schemas flag", () => {
  test("is off unless requested", () => {
    expect(declared("/mcp")).toEqual([]);
    expect(declared("/mcp/all")).toEqual([]);
  });

  test("declares a schema for the listed tools that return JSON", () => {
    const names = declared("/mcp/all/fl_output_schemas");
    expect(names).toContain("get-asset-details");
    expect(names).toContain("list-images");
    expect(names).toContain("transform-asset");
    expect(names).not.toContain("generate-archive");
    expect(names).not.toContain("get-tx-reference");
    expect(names).toContain("sign-upload");
    expect(outputSchemaOf("sign-upload")?.["type"]).toBe("array");
  });

  test("list tools declare none when they can answer in CSV", () => {
    const names = declared("/mcp/all/fl_output_schemas/f_auto");
    expect(names).not.toContain("list-images");
    expect(names).not.toContain("search-assets");
    expect(names).toContain("get-asset-details");
    expect(hasOutputSchema("list-images", "csv")).toBe(false);
    expect(hasOutputSchema("list-images", "json")).toBe(true);
  });

  test("declares none for the dynamic tools", () => {
    expect(declared("/mcp/all/fl_dynamic.output_schemas")).toEqual([]);
  });

  test("covers only the listed part of a mixed selection", () => {
    const names = declared("/mcp/core/video,fl_dynamic/fl_output_schemas");
    expect(names).toContain("get-asset-details");
    expect(names).not.toContain("search_tools");
  });
});

describe("structured results", () => {
  test("a JSON object is also given as structured content", () => {
    const { logger, warnings } = recorder();
    const result = structuredResult(
      text('{"resources":[{"public_id":"a"}]}'),
      "list-images",
      logger,
    );
    expect(result.structuredContent).toEqual({ resources: [{ public_id: "a" }] });
    expect(result.content).toEqual(text('{"resources":[{"public_id":"a"}]}').content);
    expect(warnings).toEqual([]);
  });

  test("a JSON array is given as it is", () => {
    const { logger, warnings } = recorder();
    const result = structuredResult(text('[{"a":1}]'), "sign-upload", logger);
    expect(result.structuredContent).toEqual([{ a: 1 }]);
    expect(warnings).toEqual([]);
  });

  test("a result that is not JSON is given as its text, with a warning", () => {
    const { logger, warnings } = recorder();
    const result = structuredResult(text("OK"), "delete-folder", logger);
    expect(result.structuredContent).toBe("OK");
    expect(warnings).toEqual([{ tool: "delete-folder" }]);
  });

  test("an error is returned as it is", () => {
    const { logger } = recorder();
    const error = { ...text("failed"), isError: true };
    expect(structuredResult(error, "list-images", logger)).toBe(error);
  });
});

describe("lenient schema", () => {
  test("a matching result passes without a warning", async () => {
    const { logger, warnings } = recorder();
    const schema = lenientSchema("list-tags", logger);
    const value = { tags: ["a"] };
    expect(await schema["~standard"].validate(value)).toEqual({ value });
    expect(warnings).toEqual([]);
  });

  test("a result that does not match is logged and still accepted", async () => {
    const { logger, warnings } = recorder();
    const schema = lenientSchema("list-tags", logger);
    const value = { tags: "not-a-list" };
    expect(await schema["~standard"].validate(value)).toEqual({ value });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.["tool"]).toBe("list-tags");
  });
});
