/*
 * A file on the user's computer goes through upload-from-computer, not
 * upload-asset, whenever the server lists upload-from-computer.
 *
 * upload-asset's generated description offers local paths (file://), and in
 * local mode such a call works, so the model took that path and the file
 * picker never opened. Two things stop that, in local and hosted mode alike
 * and whatever the sign-in (API key or OAuth):
 *
 * - tools/list: upload-asset's description and its `file` field no longer
 *   offer local paths, and send the model to upload-from-computer.
 * - tools/call: upload-asset refuses a local file reference before any
 *   request is sent, when the client declared MCP Apps support. A client
 *   without it cannot show the picker, and upload-from-computer tells the
 *   model there to use upload-asset with a file:// path (local mode), so
 *   that call has to keep working.
 *
 * When the server cannot tell whether the client shows apps (a 2025-era
 * client of the hosted server: see clientAppSupport in ui-hint.ts), a hosted
 * server still refuses, since it can never read the user's disk, and its text
 * covers a client without the picker too. A local server lets the call
 * through: it can read the file.
 *
 * The server registers this only when it lists upload-from-computer. Without
 * it (upload app off, or a selection without it) upload-asset is left as it
 * is, and so is an upload-asset reached through a dynamic executor.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { isRemoteMCP } from "../../hooks/runtimeMode.js";
import { clientAppSupport } from "./ui-hint.js";
import { UPLOAD_FROM_COMPUTER_TOOL } from "./upload-from-computer.js";

export const UPLOAD_ASSET_TOOL = "upload-asset";

export const LOCAL_FILE_REFUSAL =
  "This is a file on the user's computer. "
  + `Call ${UPLOAD_FROM_COMPUTER_TOOL}: it opens a view where the user picks the files, and the view uploads them. `
  + `Do not retry ${UPLOAD_ASSET_TOOL} with this path.`;

// A hosted server, for a client whose capabilities it does not know.
export const LOCAL_FILE_REFUSAL_UNKNOWN =
  "This is a file on the user's computer, which this server cannot read. "
  + `Call ${UPLOAD_FROM_COMPUTER_TOOL}, and if no file picker view appears, ask the user for a public HTTPS URL of the file. `
  + `Do not retry ${UPLOAD_ASSET_TOOL} with this path.`;

// The generated text this module rewrites (src/mcp-server/tools/uploadUpload.ts
// and src/models/uploadrequest.ts). test/apps/attach.test.ts fails if a
// regenerated description stops containing them.
const GENERATED_LOCAL_PATH_LINE =
  "- Local file paths (SDKs/MCP server only). For MCP server path MUST start with file://\n";
const GENERATED_FILE_FIELD_LOCAL_ITEM = "- Local file path starting with file://.\n";
const GENERATED_SOURCES_END = "- FTP addresses\n";

const USE_PICKER =
  `For a file on the user's computer, call ${UPLOAD_FROM_COMPUTER_TOOL}: it opens a view where the user picks the files. `
  + "Don't pass a local path here.";

/**
 * True for a file on the user's computer: a file: URL, an absolute path
 * (/…, ~/…, C:\…, \\server\…) or a relative one (photo.jpg, ./photo.jpg).
 * False for a URL with a scheme (https:, http:, s3:, gs:, ftp:, data:).
 *
 * A scheme has two or more characters, so a Windows drive letter (C:) is
 * read as a path.
 */
export function isLocalFileReference(file: string): boolean {
  const value = file.trim();
  if (value === "") return false;
  const scheme = /^([a-z][a-z0-9+.-]+):/i.exec(value)?.[1];
  if (scheme) return scheme.toLowerCase() === "file";
  return true;
}

export function pickerDescription(description: string): string {
  return description
    .replace(GENERATED_LOCAL_PATH_LINE, "")
    .replace(GENERATED_SOURCES_END, `${GENERATED_SOURCES_END}\n${USE_PICKER}\n`);
}

export function pickerFileFieldDescription(description: string): string {
  return description.replace(
    GENERATED_FILE_FIELD_LOCAL_ITEM,
    `\n${USE_PICKER}\n`,
  );
}

type JsonObject = Record<string, unknown>;

const asObject = (value: unknown): JsonObject | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as JsonObject
    : undefined;

// upload-asset as tools/list lists it, with the texts above. Builds new
// objects: the SDK may hand out the same schema object on every call.
export function withPickerTexts(tool: JsonObject): JsonObject {
  const out: JsonObject = { ...tool };
  if (typeof tool["description"] === "string") {
    out["description"] = pickerDescription(tool["description"]);
  }
  const schema = asObject(tool["inputSchema"]);
  const file = asObject(asObject(schema?.["properties"])?.["file"]);
  if (schema && file && typeof file["description"] === "string") {
    out["inputSchema"] = {
      ...schema,
      properties: {
        ...asObject(schema["properties"]),
        file: {
          ...file,
          description: pickerFileFieldDescription(file["description"]),
        },
      },
    };
  }
  return out;
}

export function localFileReference(args: unknown): string | undefined {
  // The parameters are listed next to each other; a call may also wrap them.
  const given = asObject(args);
  return [given?.["file"], asObject(given?.["upload_request"])?.["file"]]
    .find((file): file is string => typeof file === "string" && isLocalFileReference(file));
}

export function attachLocalFileGuard(server: McpServer): void {
  server.server.use("tools/list", async (request, ctx, next) => {
    const result = await next(request, ctx);
    const tools = (result as { tools?: unknown }).tools;
    if (!Array.isArray(tools)) return result;
    return {
      ...result,
      tools: tools.map((tool) =>
        asObject(tool)?.["name"] === UPLOAD_ASSET_TOOL
          ? withPickerTexts(tool as JsonObject)
          : tool
      ),
    };
  });

  // Runs before the SDK validates the arguments and before upload-asset
  // builds its request, so a refused call sends nothing.
  server.server.use("tools/call", async (request, ctx, next) => {
    const params = request.params as { name?: unknown; arguments?: unknown } | undefined;
    if (
      params?.name === UPLOAD_ASSET_TOOL
      && localFileReference(params.arguments) !== undefined
    ) {
      const support = clientAppSupport(server, ctx);
      const refusal = support === "yes"
        ? LOCAL_FILE_REFUSAL
        : support === "unknown" && isRemoteMCP()
        ? LOCAL_FILE_REFUSAL_UNKNOWN
        : undefined;
      if (refusal !== undefined) {
        return { content: [{ type: "text", text: refusal }], isError: true };
      }
    }
    return next(request, ctx);
  });
}
