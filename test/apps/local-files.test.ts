import { describe, expect, test } from "bun:test";
import { isLocalFileReference } from "../../src/mcp-server/apps/local-file-guard.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { inputSchemaOf } from "../../src/mcp-server/selection/parameters.ts";
import { connect, inEnvironment, type Options, type Result } from "./connect.ts";

const UPLOAD = "upload-asset";
const textOf = (result: Result) => result.content.map((c) => c.text);
const failing = (message: string) => () => new Response(JSON.stringify({ error: { message } }), { status: 400 });

// Calls upload-asset and returns its answer and the files the API was sent.
async function upload(file: string, options: Options = {}, wrapped = false) {
  return inEnvironment(options, async () => {
    const sent: string[] = [];
    const api = async (request: Request) => {
      sent.push(((await request.clone().json()) as { file: string }).file);
      return options.api ? options.api(request) : new Response(JSON.stringify({ asset_id: "a1", public_id: "walnut-chair" }));
    };
    const connection = await connect({ ...options, api });
    const args = wrapped ? { resource_type: "image", upload_request: { file } } : { resource_type: "image", file };
    return { ...await connection.call(UPLOAD, args), sent };
  });
}

describe("what counts as a local file", () => {
  test.each([
    "file:///Users/maya/walnut chair.png", "FILE:///tmp/a.png", "file://C:\\Users\\maya\\a.png", "sandbox:/mnt/data/a.png",
    "/Users/maya/a.png", "~/Desktop/a.png", "a.png", "./photos/a.png", "C:\\Users\\maya\\a.png", "photos/walnut chair",
  ])("%s is", (file) => expect(isLocalFileReference(file)).toBe(true));

  test.each([
    "", "https://example.com/a.png", "s3://catalog/a.png", "gs://catalog/a.png", "ftp://ftp.example.com/a.png",
    "data:image/png;base64,iVBORw0KGgo=",
  ])("%s is not", (file) => expect(isLocalFileReference(file)).toBe(false));

  test("file content as base64 is not, whatever the file type", () => {
    for (const first of [0x89, 0xff, 0x25, 0x00]) {
      const content = Buffer.concat([Buffer.from([first]), Buffer.alloc(3000, 7)]).toString("base64");
      expect(isLocalFileReference(content)).toBe(false);
      expect(isLocalFileReference(content.replace(/(.{76})/g, "$1\n"))).toBe(false);
    }
    expect(isLocalFileReference(`/Users/maya/${"deep/".repeat(300)}a.png`)).toBe(true);
  });
});

describe("a path on a local server with an API key", () => {
  test("is read and uploaded, with the characters it has", async () => {
    const path = `${process.env["TMPDIR"] ?? "/tmp"}/walnut chair 100%25.png`;
    await Bun.write(path, "not really a png");
    const result = await upload(`file://${path}`);
    expect(result.isError ?? false).toBe(false);
    expect(result.sent).toEqual([`data:application/octet-stream;base64,${btoa("not really a png")}`]);
    await Bun.file(path).delete();
  });

  test("that cannot be read keeps the error and names another way", async () => {
    const { isError, content, sent } = await upload("file:///nowhere/walnut-chair.png");
    expect(isError).toBe(true);
    expect(sent).toEqual([]);
    expect(content[0]!.text).toContain("Failed to read file");
    expect(content.at(-1)!.text).toStartWith("Otherwise take the first that works: (1) if the file has a public link");
  });

  test("without file:// gets the same path with it", async () => {
    for (const path of ["/Users/maya/walnut chair.png", "C:\\Users\\maya\\walnut-chair.png"]) {
      const result = await upload(path, { api: failing(`Unsupported source URL: ${path}`) });
      expect(textOf(result).at(-1)).toBe(`Pass it as file://${path}`);
    }
  });

  test("any other error stays as it is", async () => {
    const result = await upload("walnut-chair.png", { api: failing("Invalid upload preset") });
    expect(result.content).toHaveLength(1);
  });
});

describe("the generated definition", () => {
  // The server replaces these lines; a new wording in the API spec must not bring them back.
  test("still holds the lines that are replaced", () => {
    const entry = ToolCatalog.load().get(UPLOAD)!;
    expect(entry.def.description).toContain("- Local file paths (SDKs/MCP server only). For MCP server path MUST start with file://\n");
    expect(JSON.stringify(inputSchemaOf(entry))).toContain("- Local file path starting with file://.\\n");
  });
});
