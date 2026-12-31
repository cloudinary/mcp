import { describe, expect, test } from "bun:test";
import { connect, type Connection, connectModern, inEnvironment, type Options, type Result, type SignIn, type Tool, type Views } from "./connect.ts";

const UPLOAD = "upload-asset", PICKER = "upload-from-device", SIGN = "sign-upload";
const PHOTO = "/Users/maya/walnut chair.png";

type Route = "path" | "picker" | "sign" | "link";

// The tools a layout serves, and how.
type Layout = { name: string; path: string; upload: boolean; sign: boolean; picker: boolean; via?: string; describe?: string; filter?: Options["filter"] };
const LAYOUTS: Layout[] = [
  { name: "listed", path: "/mcp/core", upload: true, sign: true, picker: true },
  { name: "shortened", path: "/mcp/core,q_auto:eco", upload: true, sign: true, picker: true, describe: "describe-tool" },
  { name: "on demand", path: "/mcp/all,fl_dynamic", upload: true, sign: true, picker: true, via: "execute-destructive", describe: "describe-tool" },
  { name: "behind one tool", path: "/mcp/all,fl_dynamic:1", upload: true, sign: true, picker: true, via: "cloudinary", describe: "cloudinary" },
  { name: "without sign-upload", path: "/mcp/core,-op_sign-upload", upload: true, sign: false, picker: true },
  { name: "on demand without sign-upload", path: "/mcp/all,fl_dynamic:3,-op_sign-upload", upload: true, sign: false, picker: true, via: "execute", describe: "describe-tool" },
  { name: "without upload-asset", path: "/mcp/core,-op_upload-asset", upload: false, sign: true, picker: true },
  { name: "the picker alone", path: "/mcp/op_upload-from-device", upload: false, sign: false, picker: true },
  // Drops upload-asset and sign-upload when they are registered, after the selection.
  { name: "filtered by annotation", path: "/mcp/core", upload: false, sign: false, picker: true, filter: { destructiveHint: false } },
];

const SERVERS: { hosted: boolean; signIn: SignIn; noClient?: boolean }[] = [
  { hosted: false, signIn: "key" },
  { hosted: false, signIn: "oauth" },
  { hosted: false, signIn: "none" },
  { hosted: true, signIn: "key" },
  { hosted: true, signIn: "oauth" },
  { hosted: true, signIn: "none", noClient: true },
];

// What works in a case, from what the user would see.
function working(layout: Layout, { hosted, signIn }: typeof SERVERS[number], views: Views): Set<Route> {
  const found = new Set<Route>();
  if (!hosted && signIn === "none") return found;
  // A hosted deployment replaces the sign-upload that is listed, and not the one behind an executor.
  const signs = layout.sign && (signIn === "key" || (hosted && !layout.via));
  if (layout.upload) found.add("link");
  if (layout.upload && !hosted && signIn === "key") found.add("path");
  if (signs) found.add("sign");
  if (signs && layout.picker && views !== "no") found.add("picker");
  return found;
}

// The routes a text sends the model to.
function named(text: string): Set<Route> {
  const advice = text
    // A warning against the picker is no route, and neither is the name of a tool that says itself where it works.
    .replace(/[^.]*don't call upload-from-device[^.]*\./g, "")
    .replace(/"name":"(?:upload-asset|sign-upload)"/g, "");
  const found = new Set<Route>();
  if (/file:\/\/|local file path/i.test(advice)) found.add("path");
  if (advice.includes(PICKER)) found.add("picker");
  if (advice.includes(SIGN)) found.add("sign");
  if (/\bfor (its|a) public link|public link/.test(advice)) found.add("link");
  return found;
}

const textOf = (result: Result) => result.content.map((c) => c.text).join("\n");
const fileField = (tool: Tool | undefined) => tool?.inputSchema.properties?.["file"]?.description ?? "";
const run = (connection: Pick<Connection, "call">, via: string | undefined, name: string, args: object) =>
  via === undefined ? connection.call(name, args)
    : connection.call(via, { ...(via === "cloudinary" ? { action: "execute" } : {}), name, arguments: args });

// Every text of a connection that tells the model how to upload a local file, by where it is.
async function uploadTexts(connection: Connection, layout: Layout): Promise<Record<string, string>> {
  const texts: Record<string, string> = {};
  const uploading = connection.instructions.split("\n").find((line) => line.startsWith("- Uploading"));
  if (connection.instructions) texts["instructions"] = uploading ?? "";
  const tools = await connection.tools();
  for (const name of [UPLOAD, PICKER, SIGN]) {
    const tool = tools.find((t) => t.name === name);
    if (tool) texts[`${name} description`] = tool.description;
  }
  if (tools.some((t) => t.name === UPLOAD)) texts["file field"] = fileField(tools.find((t) => t.name === UPLOAD));
  if (layout.describe && tools.some((t) => t.name === layout.describe)) {
    const single = layout.describe === "cloudinary";
    const action = single ? { action: "describe" } : {};
    if (layout.via) {
      texts["search"] = textOf(await connection.call(single ? "cloudinary" : "search-tools", { ...(single ? { action: "search" } : {}), search_terms: ["upload"] }));
    }
    const picker = textOf(await connection.call(layout.describe, { ...action, tools: [{ name: PICKER }] }));
    if (picker !== `Unknown tools: ${PICKER}`) texts["describe the picker"] = picker;
    const described = await connection.call(layout.describe, { ...action, tools: [{ name: UPLOAD }, ...(layout.sign ? [{ name: SIGN }] : [])] });
    texts["describe"] = textOf(described);
    texts["describe one parameter"] = textOf(await connection.call(layout.describe, { ...action, tools: [{ name: UPLOAD, parameters: ["file"] }] }));
  }
  return texts;
}

for (const server of SERVERS) {
  const { hosted, signIn, noClient } = server;
  describe(`${hosted ? "hosted" : "local"} server, ${noClient ? "before sign-in" : signIn}`, () => {
    for (const layout of LAYOUTS) {
      for (const views of ["yes", "no", "unknown"] as Views[]) {
        const options: Options = { path: layout.path, filter: layout.filter, hosted, signIn, views, noClient };
        const works = working(layout, server, views);
        const label = `${layout.name}, views: ${views}`;

        test(`${label}: every text names only what works`, () => inEnvironment(options, async () => {
          for (const [where, text] of Object.entries(await uploadTexts(await connect(options), layout))) {
            for (const route of named(text)) expect({ where, route, works: works.has(route), text }).toMatchObject({ works: true });
          }
        }));

        test(`${label}: the instructions name a way, or say there is none`, () => inEnvironment(options, async () => {
          const { instructions } = await connect(options);
          if (!instructions) return;
          const uploading = instructions.split("\n").find((line) => line.startsWith("- Uploading"))!;
          if (works.size > 0) expect(named(uploading).size, uploading).toBeGreaterThan(0);
          else expect(uploading).toMatch(/can't upload|no way to upload/);
        }));

        test(`${label}: the picker is listed only where it works`, () => inEnvironment(options, async () => {
          const names = (await (await connect(options)).tools()).map((t) => t.name);
          expect(names.includes(PICKER)).toBe(works.has("picker") && !layout.via);
        }));

        if (noClient) continue;
        if (layout.sign) {
          test(`${label}: sign-upload works where it is named, and its error names only what works`, () => inEnvironment(options, async () => {
            const result = await run(await connect(options), layout.via, SIGN, { uploads: [{ public_id: "walnut-chair" }] });
            expect(result.isError ?? false).toBe(!works.has("sign"));
            for (const route of works.has("sign") ? [] : named(textOf(result).replace(/^sign-upload needs/, ""))) {
              expect({ route, works: works.has(route), text: textOf(result) }).toMatchObject({ works: true });
            }
          }));
        }

        test(`${label}: the picker's answer names only what works`, () => inEnvironment(options, async () => {
          const result = await run(await connect(options), layout.via && layout.via.replace("destructive", "write"), PICKER, {});
          const text = textOf(result);
          // Without sign-upload the picker is not among the tools on demand.
          if (layout.via && !layout.sign) {
            expect(text).toStartWith("Unknown tool: upload-from-device.");
            return;
          }
          if (works.has("picker")) expect(result.isError ?? false).toBe(false);
          else if (!layout.sign || (!hosted && signIn !== "key")) expect(result.isError).toBe(true);
          for (const route of named(text)) expect({ route, works: works.has(route), text }).toMatchObject({ works: true });
        }));

        if (!layout.upload || works.has("path")) continue;
        test(`${label}: a local path is refused before anything is sent, with what works instead`, () => inEnvironment(options, async () => {
          let sent = 0;
          const connection = await connect({ ...options, api: () => { sent++; return new Response("{}"); } });
          const result = await run(connection, layout.via, UPLOAD, { file: `file://${PHOTO}`, resource_type: "image" });
          expect(result.isError).toBe(true);
          expect(sent).toBe(0);
          const text = textOf(result);
          for (const route of named(text)) expect({ route, works: works.has(route), text }).toMatchObject({ works: true });
          if (works.size > 0) expect(named(text).size, text).toBeGreaterThan(0);
        }));
      }
    }
  });
}

describe("a client that says what it shows on every request", () => {
  for (const views of ["yes", "no"] as Views[]) {
    test(`views: ${views}`, () => {
      const options: Options = { views, hosted: true, signIn: "oauth" };
      return inEnvironment(options, async () => {
        const client = connectModern(options);
        const { instructions } = await client.request("server/discover");
        const uploading = (instructions as string).split("\n").find((line) => line.startsWith("- Uploading"))!;
        expect(named(uploading).has("picker")).toBe(views === "yes");
        expect(named(uploading).has("sign")).toBe(true);
        const names = (await client.tools()).map((t) => t.name);
        expect(names.includes(PICKER)).toBe(views === "yes");
      });
    });
  }
});

describe("the instructions", () => {
  const WARNING = "don't call upload-from-device";
  const instructionsOf = (options: Options) => inEnvironment(options, async () => (await connect(options)).instructions);

  test("warn a client without views only where the picker may still be listed", async () => {
    expect(await instructionsOf({ views: "no" })).toContain(WARNING);
    expect(await instructionsOf({ views: "no", hosted: true, signIn: "oauth" })).toContain(WARNING);
    for (const options of [{ signIn: "oauth" }, { signIn: "none" }, { path: "/mcp/core,-op_sign-upload" }, { apps: [] }] as Options[]) {
      expect(await instructionsOf({ ...options, views: "no" })).not.toContain(WARNING);
    }
    expect(await instructionsOf({ views: "yes" })).not.toContain(WARNING);
  });

  test("say that an OAuth sign-in without a cloud name can't upload yet", async () => {
    const text = await instructionsOf({ signIn: "none", env: { CLOUDINARY_OAUTH2: "test-token" } });
    expect(text).toContain("This server can't upload yet: it has no cloud name. Tell the user to add it to its settings.");
  });
});
