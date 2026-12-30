/*
 * Server metadata and instructions returned in the MCP initialize response.
 */

import type { Implementation } from "@modelcontextprotocol/sdk/types.js";
import { isRemoteMCP } from "../hooks/runtimeMode.js";

const ICON_BASE =
  "https://cloudinary-res.cloudinary.com/image/upload/docsite/brand-assets";

export const serverInfo: Omit<Implementation, "name" | "version"> = {
  title: "Cloudinary",
  description:
    "Upload, generate, organize, search, and transform images, videos, and files with AI-powered tools.",
  websiteUrl: "https://cloudinary.com/documentation/cloudinary_llm_mcp",
  icons: [32, 96, 192].map((size) => ({
    src: `${ICON_BASE}/cloudinary_favicon_${size}x${size}.png`,
    mimeType: "image/png",
    sizes: [`${size}x${size}`],
  })),
};

// A server that lists upload-from-computer sends every local file through it. Without it a local
// server reads file:// paths, and a hosted one has no filesystem access and offers sign-upload instead.
function uploadGuidance(picker: boolean): string {
  return "- Uploading: upload-asset accepts an HTTPS URL, a private S3 or Google Storage bucket URL, or an FTP address. "
    + (picker
      ? "For a file on the user's computer, always call upload-from-computer: it opens a view in the chat where the user picks the files, and the view uploads them. "
        + "It uploads nothing by itself, so tell the user in one short sentence to choose the files there, and do not say that anything was uploaded."
      : isRemoteMCP()
      ? "For a file on the user's machine, use sign-upload and POST the file directly to the Upload API. Paths inside the assistant's own sandbox are not reachable."
      : "For a local file, pass its path as file:///absolute/path.");
}

// Tells the model that the user already sees the results of these tools.
function viewGuidance(tools: string[]): string {
  if (tools.length === 0) return "";
  const listed = tools.length === 1 ? tools[0]! : `${tools.slice(0, -1).join(", ")} and ${tools.at(-1)}`;
  return `\n- Interactive views: on a host that supports MCP Apps, ${listed} can show the result to the user in an interactive view. When the view is shown, the user already sees everything in it, so do not repeat the result in your reply: no markdown images, no image links, no table and no list of the assets. The whole reply is one short, inviting sentence that offers a next step. On a host without that view, present the result as usual.`;
}

// Builds the instructions for a connection from the listed tools whose result opens in an app.
export function buildInstructions(viewTools: ReadonlySet<string> = new Set()): string {
  const shown = [...viewTools].filter((name) => name !== "upload-from-computer").sort();
  // "Click one" fits only a server that shows the gallery.
  const example = viewTools.has("list-images") || viewTools.has("search-assets")
    ? "Here are your latest images. Click one you like and tell me what you'd like to do with it, maybe a crop for Instagram?"
    : "Want me to crop one of them for Instagram?";
  return `Cloudinary: store, find, edit, transform and generate images and videos in the user's Cloudinary account.

- Creating images: when the user wants a new image or a variation of an existing one, use generate-image (from a text prompt) or generate-image-from-images (a prompt plus up to 4 reference images by URL or asset_id). The result is saved directly to the account, ready to deliver and transform, with no separate upload step. Use model.mode "auto" unless the user names a model.
${uploadGuidance(viewTools.has("upload-from-computer"))}
- Finding: search-assets is the main entry point (tags, folder, format, metadata, dates) and returns the asset_id and public_id other tools need. visual-search-assets finds images by a text description or a similar image. list-images, list-videos and list-files are for plain listing.
- Identifiers: get-asset-details, asset-update and delete-asset take asset_id; manage-asset-tags, asset-rename and transform-asset take public_id.
- Transforming: transform-asset creates derived versions (resize, crop, format, effects). Call get-tx-reference once per session first for valid syntax.${viewGuidance(shown)}
- Next steps: after you show, find, upload, generate or transform assets, offer one next step as a question, for example "${example}" Fit it to what this user has been doing in the conversation and what you know about how they work; with nothing to go on, offer to transform, tag or share. Offer only what your available tools can do. Skip the offer after an error or an empty result, or when the user already said what comes next, and wait for the answer before you start.
- Overwrites: upload-asset replaces an existing public_id by default, and delete-asset is permanent. Confirm with the user first.
- Docs: https://cloudinary.com/documentation/llms.txt indexes all Cloudinary docs; append .md to a documentation URL for Markdown.`;
}

// What a server created without a selection says (server.ts).
export const instructions = buildInstructions();
