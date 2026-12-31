import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { CloudinaryCore } from "../../src/core.ts";
import {
  resolveCredentials,
  serializeUploadParams,
  signFields,
  signUpload,
  stringToSign,
} from "../../src/mcp-server/signUpload.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { Selection } from "../../src/mcp-server/selection/selection.ts";

const creds = {
  apiKey: "1234",
  apiSecret: "abcd",
  cloudName: "demo",
  host: "api.cloudinary.com",
  baseUrl: "https://api.cloudinary.com",
};

describe("sign-upload signature", () => {
  test("timestamp only matches the documented example", () => {
    const fields = serializeUploadParams({}, 1315060510);
    expect(stringToSign(fields)).toBe("timestamp=1315060510");
    expect(signFields(fields, "abcd")).toBe(
      "a21ad0f63beb4de2e5575204b79ab90bffb02c10",
    );
  });

  test("eager and public_id match the documented example", () => {
    const signed = signUpload(
      { public_id: "sample_image", eager: "w_400,h_300,c_pad|w_260,h_200,c_crop" },
      creds,
      1315060510,
    );
    expect(stringToSign(signed.upload_params)).toBe(
      "eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510",
    );
    expect(signed.signature).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });

  test("unsigned and blank parameters are dropped, timestamp is always fresh", () => {
    const fields = serializeUploadParams({
      file: "x",
      resource_type: "image",
      api_key: "k",
      signature: "s",
      cloud_name: "c",
      timestamp: 9999999999,
      folder: "",
      tags: [],
      public_id: "p",
    }, 100);
    expect(fields).toEqual({ public_id: "p", timestamp: "100" });
  });

  test("values are serialized as posted", () => {
    const fields = serializeUploadParams({
      tags: ["a", "b"],
      overwrite: false,
      auto_tagging: 0.6,
      metadata: { sku: "a=b|c", colors: ["red", "blue"] },
      access_control: [{ access_type: "anonymous" }],
    }, 1);
    expect(fields).toEqual({
      tags: "a,b",
      overwrite: "false",
      auto_tagging: "0.6",
      metadata: 'sku=a\\=b\\|c|colors=["red","blue"]',
      access_control: '[{"access_type":"anonymous"}]',
      timestamp: "1",
    });
  });

  test("& inside a value is escaped in the string to sign only", () => {
    const fields = serializeUploadParams({ context: "alt=a&b" }, 1);
    expect(fields["context"]).toBe("alt=a&b");
    expect(stringToSign(fields)).toBe("context=alt=a%26b&timestamp=1");
  });

  test("the secret is not in the result", () => {
    const signed = signUpload({ public_id: "p" }, { ...creds, apiSecret: "s3cr3t-value" });
    expect(JSON.stringify(signed)).not.toContain("s3cr3t-value");
  });
});

describe("sign-upload selection", () => {
  const catalog = ToolCatalog.load();
  const resolve = (url: string) =>
    Selection.fromRequest(new Request("http://localhost" + url)).resolve(catalog);

  test("is in core and in the upload sub-module", () => {
    expect(resolve("/mcp").tools).toContain("sign-upload");
    expect(resolve("/mcp/m_assets:upload").tools).toEqual([
      "upload-asset",
      "upload-from-device",
      "sign-upload",
    ].filter((n) => catalog.toolNames.includes(n)).sort((a, b) =>
      catalog.toolNames.indexOf(a) - catalog.toolNames.indexOf(b)
    ));
  });

  test("a read-only selection cannot sign", () => {
    expect(resolve("/mcp/t_all,x_write").tools).not.toContain("sign-upload");
    expect(resolve("/mcp?readonly=true").tools).not.toContain("sign-upload");
  });
});

describe("sign-upload credentials", () => {
  const ENV = ["CLOUDINARY_URL", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const saved = ENV.map((name) => process.env[name]);

  beforeEach(() => {
    delete process.env["CLOUDINARY_URL"];
    process.env["CLOUDINARY_CLOUD_NAME"] = "env-cloud";
    process.env["CLOUDINARY_API_KEY"] = "env-key";
    process.env["CLOUDINARY_API_SECRET"] = "env-secret";
  });
  afterEach(() => {
    ENV.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  });

  function client(security: unknown, options: { cloud_name?: string } = { cloud_name: "req-cloud" }) {
    return {
      _baseURL: new URL("https://api-eu.cloudinary.com"),
      _options: { ...options, security },
    } as unknown as CloudinaryCore;
  }

  test("a request with no credentials signs with the environment's", async () => {
    for (const security of [undefined, { oauth2: "" }, async () => ({ oauth2: "" })]) {
      expect(await resolveCredentials(client(security, {}))).toEqual({
        apiKey: "env-key",
        apiSecret: "env-secret",
        cloudName: "env-cloud",
        host: "api-eu.cloudinary.com",
        baseUrl: "https://api-eu.cloudinary.com",
      });
    }
  });

  test("request credentials are read in either spelling", async () => {
    const spellings = [
      { api_key: "req-key", api_secret: "req-secret" },
      { apiKey: "req-key", apiSecret: "req-secret" },
    ];
    for (const cloudinaryAuth of spellings) {
      expect(await resolveCredentials(client({ cloudinaryAuth }))).toEqual({
        apiKey: "req-key",
        apiSecret: "req-secret",
        cloudName: "req-cloud",
        host: "api-eu.cloudinary.com",
        baseUrl: "https://api-eu.cloudinary.com",
      });
    }
  });

  test("a request with its own credentials never gets the environment's", async () => {
    const own = [
      { oauth2: "token" },
      async () => ({ oauth2: "token" }),
      { oauth2: "token", cloudinaryAuth: { api_key: "k", api_secret: "s" } },
      { cloudinaryAuth: { api_key: "req-key" } },
      { cloudinaryAuth: {} },
    ];
    for (const security of own) {
      expect(await resolveCredentials(client(security))).toBeUndefined();
    }
  });
});
