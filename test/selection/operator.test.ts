import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { env, resetEnv } from "../../src/lib/env.ts";
import {
  debugLogger,
  dropStaticCredentials,
  redact,
} from "../../src/mcp-server/selection/operator.ts";

const CREDENTIALS = {
  CLOUDINARY_URL: "cloudinary://key:secret@cloud",
  CLOUDINARY_API_KEY: "key",
  CLOUDINARY_API_SECRET: "secret",
  CLOUDINARY_OAUTH2: "token",
  CLOUDINARY_CLOUD_NAME: "cloud",
};

afterEach(() => {
  for (const name of Object.keys(CREDENTIALS)) delete process.env[name];
  delete process.env["CLOUDINARY_DEBUG"];
  delete process.env["CLOUDINARY_CLOUD_NAME"];
  resetEnv();
});

describe("redact", () => {
  test("hides the Authorization header value", () => {
    expect(redact("authorization: Basic a2V5OnNlY3JldA==")).toBe(
      "authorization: [redacted]",
    );
    expect(redact("Authorization: Bearer abc")).toBe(
      "Authorization: [redacted]",
    );
  });

  test("leaves other lines and values alone", () => {
    expect(redact("content-type: application/json")).toBe(
      "content-type: application/json",
    );
    expect(redact("x-authorization-note: yes")).toBe(
      "x-authorization-note: yes",
    );
    const body = { authorization: "kept" };
    expect(redact(body)).toBe(body);
  });
});

describe("debugLogger", () => {
  test("is off unless debug output is asked for", () => {
    expect(debugLogger("info")).toBeUndefined();
  });

  test("is on for the debug level and for CLOUDINARY_DEBUG", () => {
    expect(debugLogger("debug")).toBeDefined();
    process.env["CLOUDINARY_DEBUG"] = "true";
    resetEnv();
    expect(debugLogger("info")).toBeDefined();
  });

  test("does not cache the environment before the SDK reads it", () => {
    resetEnv();
    debugLogger("info");
    process.env["CLOUDINARY_CLOUD_NAME"] = "late";
    expect(env().CLOUDINARY_CLOUD_NAME).toBe("late");
  });

  test("prints headers without the Authorization value", () => {
    const log = spyOn(console, "log").mockImplementation(() => {});
    try {
      const logger = debugLogger("debug");
      logger?.log("authorization: Basic a2V5OnNlY3JldA==");
      logger?.log("accept: application/json");
      expect(log.mock.calls).toEqual([
        ["authorization: [redacted]"],
        ["accept: application/json"],
      ]);
    } finally {
      log.mockRestore();
    }
  });
});

describe("dropStaticCredentials", () => {
  test("removes the operator's credentials from the environment", () => {
    Object.assign(process.env, CREDENTIALS);
    resetEnv();
    expect(env().CLOUDINARY_API_SECRET).toBe("secret");

    dropStaticCredentials();

    for (const name of Object.keys(CREDENTIALS)) {
      expect(process.env[name]).toBeUndefined();
    }
    expect(env().CLOUDINARY_API_KEY).toBeUndefined();
    expect(env().CLOUDINARY_API_SECRET).toBeUndefined();
    expect(env().CLOUDINARY_OAUTH2).toBeUndefined();
    expect(env().CLOUDINARY_CLOUD_NAME).toBeUndefined();
  });
});
