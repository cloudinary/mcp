import { describe, expect, test } from "bun:test";
import { connect, inEnvironment, type Options, type Result } from "./connect.ts";

const NOTE = "The user sees this result in an interactive Cloudinary view in the chat.";
const PICKER = "upload-from-device";
const LISTED = { resources: [{ asset_id: "a1", public_id: "spring/blue-mug", format: "jpg", resource_type: "image", type: "upload" }] };
const api = () => Response.json(LISTED);

// A request that comes alone: nothing in it tells what the client shows.
const alone = (clientShowsApps: boolean | undefined, options: Options = {}): Options =>
  ({ hosted: true, views: "unknown", api, clientShowsApps, ...options });
const lastText = ({ content }: Result) => content.at(-1)!.text;

const listImages = (options: Options) => inEnvironment(options, async () => (await connect(options)).call("list-images"));

describe("a server that serves one request", () => {
  test("adds the note about the view when the caller knows that the client shows apps", async () => {
    const result = await listImages(alone(true));
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0]!.text).resources[0].public_id).toBe("spring/blue-mug");
    expect(lastText(result)).toBe(NOTE);
  });

  test("adds it to a tool that runs through an executor", async () => {
    const options = alone(true, { path: "/mcp/all,fl_dynamic" });
    const result = await inEnvironment(options, async () =>
      (await connect(options)).call("execute-read", { name: "list-images", arguments: {} }));
    expect(lastText(result)).toBe(NOTE);
  });

  test("adds no note when the caller knows nothing, or knows that the client shows no apps", async () => {
    for (const shows of [undefined, false]) {
      const result = await listImages(alone(shows));
      expect(result.isError).toBeFalsy();
      expect(lastText(result)).not.toBe(NOTE);
    }
  });

  test("lists the picker unless the caller knows that the client shows no apps", async () => {
    const lists = async (shows: boolean | undefined) => {
      const options = alone(shows);
      const tools = await inEnvironment(options, async () => (await connect(options)).tools());
      return tools.some((tool) => tool.name === PICKER);
    };
    expect(await lists(true)).toBe(true);
    expect(await lists(undefined)).toBe(true);
    expect(await lists(false)).toBe(false);
  });

  test("says that the picker is open only when the caller knows that the client shows apps", async () => {
    const opened = async (shows: boolean | undefined) => {
      const options = alone(shows);
      return lastText(await inEnvironment(options, async () => (await connect(options)).call(PICKER)));
    };
    expect(await opened(true)).toContain("A file picker is now open");
    // The model still gets another way to upload.
    expect(await opened(undefined)).toContain("If none is shown, upload the file another way.");
    expect(await opened(false)).not.toContain("picker is now open");
  });

  test("what the client says itself comes first", async () => {
    expect(lastText(await listImages(alone(true, { views: "no" })))).not.toBe(NOTE);
    expect(lastText(await listImages(alone(false, { views: "yes" })))).toBe(NOTE);
  });
});
