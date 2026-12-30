/*
 * Custom MCP server extensions
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { Register } from "./extensions.js";
import { formatResult } from "./tools.js";
import { assetsExplicitAsset } from "../funcs/assetsExplicitAsset.js";
import { ResourceType$zodSchema } from "../models/resourcetype.js";
import { UploadRequest$zodSchema } from "../models/uploadrequest.js";
import { resolveCredentials, signUpload } from "./signUpload.js";
import type { McpApp } from "./apps/config.js";
import { registerAppResources } from "./apps/extensions.js";
import { tool$uploadFromComputer } from "./apps/upload-from-computer.js";
import { appUri } from "./apps/uri.js";
import { CONFIGURE_TOOL } from "./selection/configure.js";
import { attachSkills, loadBundledSkills } from "./skills.js";
import { txReference } from "./txReference.js";

// Removes a field's default, so a parameter the caller left out is not signed.
function withoutDefault(field: z.core.$ZodType): z.core.$ZodType {
  if (!(field instanceof z.ZodDefault)) return field;
  return z.optional(field.unwrap()).describe(field.description ?? "");
}

// Upload API parameters that can be signed: the upload request without the file.
const { file: _file, ...signableShape } =
  (UploadRequest$zodSchema as unknown as z.ZodObject<z.ZodRawShape>).shape;
const SignableUploadParams = z.object(
  Object.fromEntries(
    Object.entries(signableShape).map((
      [name, field],
    ) => [name, withoutDefault(field)]),
  ),
).catchall(z.unknown());

const TX_RULES_URL = "https://cloudinary.com/documentation/cloudinary_transformation_rules.md";

export function registerMCPExtensions(
  register: Register,
  mcpApps: McpApp[] = [],
  server?: McpServer,
): void {
  registerAppResources(register, new Set(mcpApps), server);

  // Serve the Cloudinary skills
  if (server) {
    attachSkills(server, loadBundledSkills);
  }

  // Get transformation reference tool
  register.tool({
    name: "get-tx-reference",
    description: "Get Cloudinary transformation rules documentation from official docs\n\n🚨 WHEN TO USE:\n- MANDATORY before creating, modifying, or discussing Cloudinary transformations\n- REQUIRED when user asks for image/video effects, resizing, cropping, filters, etc.\n- NOT needed for simple asset management (upload, list, delete, etc.)\n- ⚠️ CALL ONLY ONCE per session - documentation doesn't change, reuse the knowledge. Call again only when you need SDK code, with language\n\n🚨 STRICT REQUIREMENTS (when transformations are involved):\n- MUST call this tool BEFORE any transformation-related task (but only once)\n- MUST read and understand the returned documentation\n- DO NOT attempt transformations without consulting this reference\n- DO NOT make up transformation parameters\n- DO NOT guess syntax - only use documented parameters\n- DO NOT call this tool multiple times for the same language - the docs are static, remember them\n\nThis tool returns the complete, authoritative Cloudinary transformation reference that contains all valid parameters, syntax rules, and best practices. SDK code examples are left out unless you pass language.",
    scopes: ["librarian", "builder"],
    args: {
      language: z.string().optional().describe("Also return the SDK code examples in this language, for example react, nodejs or python. The result lists the available languages. Not needed for transformation URLs or transform-asset."),
    },
    annotations: {
      title: "Get Cloudinary Transformation Reference",
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
      readOnlyHint: true,
    },
    tool: async (_client, args, ctx) => {
      try {
        const response = await fetch(TX_RULES_URL, { signal: ctx.signal });

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const content = await response.text();

        return {
          content: [
            {
              type: "text",
              text: txReference(content, args.language)
            }
          ]
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error fetching transformation rules documentation: ${error instanceof Error ? error.message : 'Unknown error'}\n\nYou can view the documentation directly at: ${TX_RULES_URL}`
            }
          ],
          isError: true
        };
      }
    }
  });

  // Transform asset tool using explicit API with eager transformations
  register.tool({
    name: "transform-asset",
    description: "Generate derived transformations for existing assets using Cloudinary's explicit API with eager transformations\n\n⚠️ CRITICAL PREREQUISITES:\n1. MUST call get-tx-reference tool first\n2. MUST validate transformation syntax against official docs\n3. MUST use only documented parameters from the reference\n4. MUST follow proper URL component structure (slashes between components, commas within)\n\n📋 VALIDATION CHECKLIST:\n- ✅ Called get-tx-reference tool\n- ✅ Verified all parameters exist in official docs\n- ✅ Used correct syntax (e.g., f_auto/q_auto not f_auto,q_auto)\n- ✅ Applied proper component chaining rules\n- ✅ Included crop mode when using width/height\n\nThis tool creates actual derived assets on Cloudinary using the explicit API.",
    scopes: ["librarian", "builder"],
    args: {
      publicId: z.string().describe("The public ID of the existing asset to transform"),
      transformations: z.string().describe("VALIDATED transformation string using ONLY parameters from get-tx-reference docs. Examples: 'c_fill,w_300,h_200' or 'e_sepia/a_90'. MUST follow component rules: commas within components, slashes between components."),
      resourceType: ResourceType$zodSchema.optional().default("image").describe("The resource type of the asset"),
      invalidate: z.boolean().optional().default(false).describe("Whether to invalidate cached versions"),
    },
    annotations: {
      title: "Transform Cloudinary Asset",
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      readOnlyHint: false,
    },
    tool: async (client, args, ctx) => {
      try {
        const [result] = await assetsExplicitAsset(client, args.resourceType, {
          public_id: args.publicId,
          type: "upload",
          eager: args.transformations,
          invalidate: args.invalidate,
        }, { fetchOptions: { signal: ctx.signal } }).$inspect();

        if (!result.ok) {
          return {
            content: [{ type: "text", text: result.error.message }],
            isError: true,
          };
        }

        return formatResult(result.value);
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: `Error transforming asset: ${error instanceof Error ? error.message : 'Unknown error'}`
            }
          ],
          isError: true
        };
      }
    }
  });

  // Sign upload parameters so the caller can POST a file to the Upload API
  register.tool({
    name: "sign-upload",
    description: "Use this tool when the user wants to upload a file to Cloudinary directly from their own machine or environment. It signs Upload API parameters so the caller can POST files straight to the Cloudinary Upload API, without the API secret.\n\nNOT suitable for large files (>100 MB) or bulk uploads: use the Cloudinary CLI (`cld uploader upload`) or an SDK instead.\n\nReturns one credential object per input entry:\n  upload_params: form fields to send verbatim (includes timestamp)\n  api_key: Cloudinary API key\n  signature: signature over upload_params; invalid if any field changes\n  host: Upload API hostname\n  cloud_name: Cloudinary cloud name\n\nSend only signable params (public_id, folder, tags, context, metadata, eager, transformation, ...). file, resource_type, api_key, signature and timestamp are ignored.\n\nTo upload, POST multipart/form-data to https://<host>/v1_1/<cloud_name>/<resource_type>/upload with the file, api_key, signature and EVERY key from upload_params as its own form field. resource_type (image/video/raw/auto) is part of the URL. The signature is valid for one hour.\n\nExample:\n  curl https://<host>/v1_1/<cloud_name>/image/upload \\\n    -F 'file=@\"/path/to/photo.jpg\"' \\\n    -F 'api_key=<api_key>' -F 'signature=<signature>' \\\n    -F 'timestamp=<upload_params.timestamp>' \\\n    -F 'public_id=<upload_params.public_id>'   # one -F per upload_params key\n\nQuote the path as shown: single quotes around the -F value, double quotes around the path.",
    scopes: ["librarian", "builder"],
    args: {
      uploads: z.array(SignableUploadParams).min(1).describe("One or more sets of Upload API parameters to sign. Returns one signed credential object per entry, in the same order."),
    },
    annotations: {
      title: "Sign Upload",
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
      readOnlyHint: false,
    },
    tool: async (client, args) => {
      const creds = await resolveCredentials(client);
      if (!creds) {
        return {
          content: [{ type: "text", text: "sign-upload needs a cloud name, API key and API secret." }],
          isError: true,
        };
      }
      const signed = args.uploads.map((params) => signUpload(params, creds));
      return { content: [{ type: "text", text: JSON.stringify(signed, null, 2) }] };
    },
  });

  // Opens the upload app as a file picker; the selection server leaves it out when the app is off.
  register.tool(tool$uploadFromComputer);

  // The tool's app, spread in so it compiles against the generated tool type.
  const configureApp = {
    _meta: { ui: { resourceUri: appUri("mcp-config", CONFIGURE_TOOL) } },
  };
  // Shows the connection's tools; the selection server gives it the request's configuration.
  register.tool({
    name: CONFIGURE_TOOL,
    description: "Show which Cloudinary tools this MCP connection serves, and open an app where the user picks tools and copies a new server URL or client configuration.\n\nUse when the user asks which tools are available, wants more or fewer tools, or asks how to change this server's configuration.\n\nReturns the server URL, the tools in the tool list, and the tools found through search. The tools cannot be changed from the chat: the user replaces the URL or configuration in the client and reconnects.",
    scopes: ["librarian", "builder"],
    annotations: {
      title: "Configure MCP",
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
      readOnlyHint: true,
    },
    ...configureApp,
    tool: async () => ({
      content: [{ type: "text", text: "This server does not report its tool selection." }],
    }),
  });
}
