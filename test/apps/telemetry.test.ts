import { describe, expect, test } from "bun:test";
import { telemetryEnabled } from "../../src/mcp-server/apps/telemetry.ts";
import { CloudinaryCore } from "../../src/core.ts";
import { readExtClaim } from "../../src/hooks/tokenClaims.ts";
import { tokenCloudName } from "../../src/mcp-server/apps/tool-hooks.ts";

describe("the analytics setting", () => {
  test("is on by default, and for any other value", () => {
    for (const env of [{}, { CLOUDINARY_MCP_TELEMETRY: "" }, { CLOUDINARY_MCP_TELEMETRY: "on" }, { DO_NOT_TRACK: "0" }, { DO_NOT_TRACK: "" }]) {
      expect(telemetryEnabled(env)).toBe(true);
    }
  });

  test.each(["off", "false", "0", "no", "none", "disabled", " OFF ", "Disabled"])("CLOUDINARY_MCP_TELEMETRY=%s turns it off", (value) => {
    expect(telemetryEnabled({ CLOUDINARY_MCP_TELEMETRY: value })).toBe(false);
  });

  test.each(["1", "true", "yes", "on", "YES"])("DO_NOT_TRACK=%s turns it off", (value) => {
    expect(telemetryEnabled({ DO_NOT_TRACK: value })).toBe(false);
    expect(telemetryEnabled({ DO_NOT_TRACK: value, CLOUDINARY_MCP_TELEMETRY: "on" })).toBe(false);
  });
});

describe("the cloud name in an OAuth token", () => {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = (claims: unknown) => `${part({ alg: "none" })}.${part(claims)}.signature`;
  const nameIn = (oauth2: string) => tokenCloudName(new CloudinaryCore({ cloud_name: "sent-by-the-caller", security: { oauth2 } }));

  test("is read from its ext claim, with and without the Bearer prefix", async () => {
    const own = token({ ext: { cloud_name: "example-shop" } });
    expect(readExtClaim(own, "cloud_name")).toBe("example-shop");
    expect(await nameIn(own)).toBe("example-shop");
    expect(await nameIn(`Bearer ${own}`)).toBe("example-shop");
  });

  test("a token without one, or one that is no cloud name, gives none", async () => {
    for (const claims of [{}, { ext: {} }, { ext: null }, { ext: { cloud_name: 7 } }, { cloud_name: "example-shop" }, null]) {
      expect(readExtClaim(token(claims), "cloud_name")).toBeUndefined();
    }
    for (const broken of ["", "opaque-token", "a.b.c", "a.%%%.c"]) expect(readExtClaim(broken, "cloud_name")).toBeUndefined();
    expect(await nameIn(token({ ext: { cloud_name: '"><script>' } }))).toBeUndefined();
    expect(await nameIn("opaque-token")).toBeUndefined();
  });
});
