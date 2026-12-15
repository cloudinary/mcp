/*
 * Operator-side helpers for the generated server code: debug logging and static credentials.
 */

import { envSchema, resetEnv } from "../../lib/env.js";
import type { Logger } from "../../lib/logger.js";

// Environment variables that carry the operator's credentials.
const CREDENTIAL_ENV = [
  "CLOUDINARY_URL",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "CLOUDINARY_OAUTH2",
  "CLOUDINARY_CLOUD_NAME",
];

const AUTHORIZATION = /^(authorization:\s*).+$/i;

// Hides the value of an Authorization header line.
export function redact(message: unknown): unknown {
  return typeof message === "string"
    ? message.replace(AUTHORIZATION, "$1[redacted]")
    : message;
}

// Reads CLOUDINARY_DEBUG without env(), which would cache the environment before the SDK's hooks complete it.
function debugRequested(): boolean {
  return envSchema.parse(process.env).CLOUDINARY_DEBUG === true;
}

// Returns the SDK's debug logger when debug output is on; it never prints the Authorization header.
export function debugLogger(level: string): Logger | undefined {
  if (level !== "debug" && !debugRequested()) return undefined;
  return {
    log: (message, ...args) => console.log(redact(message), ...args),
    group: (...args) => console.group(...args),
    groupEnd: () => console.groupEnd(),
  };
}

// Removes the operator's credentials from the environment, so only a request's own are used.
export function dropStaticCredentials(): void {
  for (const name of CREDENTIAL_ENV) delete process.env[name];
  resetEnv();
}
