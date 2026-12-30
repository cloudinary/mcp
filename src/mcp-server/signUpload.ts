/*
 * Signs Upload API parameters with the API key and secret.
 */

import { createHash } from "node:crypto";
import type { CloudinaryCore } from "../core.js";
import { apiBaseOf } from "./apiBase.js";
import { CloudConfig } from "../hooks/cloudConfig.js";
import type { Security } from "../models/security.js";

// Never part of the signed parameter set.
const UNSIGNED = new Set([
  "file",
  "resource_type",
  "api_key",
  "signature",
  "cloud_name",
  "timestamp",
]);

export type SignedUpload = {
  upload_params: Record<string, string>;
  api_key: string;
  signature: string;
  base_url: string;
  host: string;
  cloud_name: string;
};

export type Credentials = {
  apiKey: string;
  apiSecret: string;
  cloudName: string;
  host: string;
  // The API address, with its scheme, port and path.
  baseUrl: string;
};

// Converts one parameter value to the form field string that is signed and posted.
export function serializeValue(name: string, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value === "" ? undefined : value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return undefined;
    return value.every((v) => typeof v !== "object" || v === null)
      ? value.filter((v) => v !== null && v !== undefined && v !== "").join(",")
      : JSON.stringify(value);
  }
  if (name === "metadata" && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) =>
        `${escapeMetadata(k)}=${
          Array.isArray(v) ? JSON.stringify(v) : escapeMetadata(String(v))
        }`
      )
      .join("|");
  }
  return JSON.stringify(value);
}

function escapeMetadata(text: string): string {
  return text.replace(/([=|"\\])/g, "\\$1");
}

// Returns the form fields to sign: unsigned and blank parameters removed, timestamp set.
export function serializeUploadParams(
  params: Record<string, unknown>,
  timestamp: number,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) {
    if (UNSIGNED.has(name)) continue;
    const text = serializeValue(name, value);
    if (text !== undefined && text !== "") out[name] = text;
  }
  out["timestamp"] = String(timestamp);
  return out;
}

// Builds "a=1&b=2" sorted by name, with "&" inside a pair escaped.
export function stringToSign(fields: Record<string, string>): string {
  return Object.keys(fields)
    .sort()
    .map((name) => `${name}=${fields[name]}`.replace(/&/g, "%26"))
    .join("&");
}

export function signFields(
  fields: Record<string, string>,
  apiSecret: string,
): string {
  return createHash("sha1")
    .update(stringToSign(fields) + apiSecret)
    .digest("hex");
}

// Signs one set of upload parameters.
export function signUpload(
  params: Record<string, unknown>,
  creds: Credentials,
  timestamp: number = Math.floor(Date.now() / 1000),
): SignedUpload {
  const fields = serializeUploadParams(params, timestamp);
  return {
    upload_params: fields,
    api_key: creds.apiKey,
    signature: signFields(fields, creds.apiSecret),
    base_url: creds.baseUrl,
    host: creds.host,
    cloud_name: creds.cloudName,
  };
}

// Key and secret as the SDK or a wrapping service may spell them.
type RequestAuth = {
  api_key?: string;
  api_secret?: string;
  apiKey?: string;
  apiSecret?: string;
};

// Returns the key and secret a request carries; undefined when it carries no credentials.
function requestAuth(security: Security | undefined): RequestAuth | undefined {
  // An OAuth token takes priority for API calls and cannot sign.
  return security?.oauth2 ? {} : security?.cloudinaryAuth;
}

// Returns the credentials to sign with: the request's own, else the environment's.
// Undefined when they are incomplete; a request's credentials never fall back to the environment.
export async function resolveCredentials(
  client: CloudinaryCore,
): Promise<Credentials | undefined> {
  const options = client._options;
  const source = options.security;
  const own = requestAuth(typeof source === "function" ? await source() : source);
  const env = own ? undefined : new CloudConfig();

  const apiKey = own ? own.api_key || own.apiKey : env?.apiKey;
  const apiSecret = own ? own.api_secret || own.apiSecret : env?.apiSecret;
  const cloudName = options.cloud_name || env?.cloudName;
  if (!apiKey || !apiSecret || !cloudName) return undefined;

  return {
    apiKey,
    apiSecret,
    cloudName,
    host: client._baseURL?.host || "api.cloudinary.com",
    baseUrl: apiBaseOf(client),
  };
}
