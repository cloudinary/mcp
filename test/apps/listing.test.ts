import { describe, expect, test } from "bun:test";
import { connect, inEnvironment, type Options } from "./connect.ts";

type Listed = { name: string; description: string; _meta?: { ui?: { visibility?: string[]; resourceUri?: string } } };

const list = (options: Options) =>
  inEnvironment(options, async () => await (await connect(options)).tools() as unknown as Listed[]);
const PATHS = ["/mcp", "/mcp/core", "/mcp/all,fl_dynamic", "/mcp/all,fl_dynamic:1", "/mcp/all,fl_dynamic:3", "/mcp/core/q_auto:eco"];

describe("who may call a tool", () => {
  test("nothing is marked when the apps are off", async () => {
    for (const path of PATHS) {
      for (const tool of await list({ path, apps: [] })) expect(tool._meta?.ui, `${path} ${tool.name}`).toBeUndefined();
    }
  });

  test("with the apps on, a tool or an executor that no app calls is for the model only", async () => {
    const marked = async (path: string) =>
      (await list({ path })).filter((tool) => String(tool._meta?.ui?.visibility) === "model").map((tool) => tool.name);
    expect(await marked("/mcp/core")).toContain("delete-asset");
    expect(await marked("/mcp/core")).not.toContain("search-assets");
    // The picker's app calls sign-upload through execute-destructive.
    expect(await marked("/mcp/all,fl_dynamic")).toEqual(["execute-write"]);
  });
});

describe("the reply guidance", () => {
  const VIEW = "one sentence is the whole reply: no table, list, links, images or details";
  const described = async (options: Options) =>
    new Map((await list({ path: "/mcp/core", ...options })).map((tool) => [tool.name, tool.description]));

  test("names a view only to a client that may show one", async () => {
    for (const [views, shown] of [["yes", true], ["unknown", true], ["no", false]] as const) {
      const descriptions = await described({ views });
      for (const name of ["list-images", "search-assets", "get-asset-details", "upload-asset"]) {
        expect(descriptions.get(name)!.includes(VIEW), `${name}, views: ${views}`).toBe(shown);
        expect(descriptions.get(name)!, name).toContain("question that offers a next step");
      }
    }
  });

  test("makes no offer in the middle of a larger task", async () => {
    const descriptions = await described({});
    for (const name of ["list-images", "upload-asset", "generate-image", "transform-asset"]) {
      expect(descriptions.get(name)!, name).toContain("Make no offer in the middle of a larger task");
    }
    const { instructions } = await inEnvironment({}, () => connect({}));
    expect(instructions).toContain("Make no offer in the middle of a larger task");
  });

  test("a shortened definition gets none", async () => {
    const descriptions = await described({ path: "/mcp/core/q_auto:eco" });
    for (const [name, description] of descriptions) expect(description, name).not.toContain("offers a next step");
  });
});
