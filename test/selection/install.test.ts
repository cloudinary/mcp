import { describe, expect, test } from "bun:test";
import {
  type Client,
  clients,
  type InstallInput,
  KEY_URL,
  serveCommand,
  shellQuote,
} from "../../src/mcp-server/selection/browser.ts";

const HOSTED_URL = "https://mcp.example.com/mcp/core,fl_dynamic/f_csv";
const LOCAL_URL = "http://localhost:2718/mcp/core,fl_dynamic/f_csv";
const LOCAL_HEADERS = { "api-key": "<api_key>", "api-secret": "<api_secret>", "cloud-name": "<cloud_name>" };
const ORDER = ["cursor", "vscode", "claude-code", "claude-desktop", "chatgpt", "codex", "gemini", "other"];
const FLAGS = ["--api-key", "<api_key>", "--api-secret", "<api_secret>", "--cloud-name", "<cloud_name>"];

const inputs: InstallInput[] = [
  { url: HOSTED_URL, surface: "hosted", auth: "oauth", run: "stdio", credentials: "flags" },
  { url: HOSTED_URL, surface: "hosted", auth: "key", run: "stdio", credentials: "flags" },
  { url: LOCAL_URL, surface: "local", auth: "oauth", run: "stdio", credentials: "flags" },
  { url: LOCAL_URL, surface: "local", auth: "oauth", run: "stdio", credentials: "env" },
  { url: LOCAL_URL, surface: "local", auth: "oauth", run: "url", credentials: "headers" },
  { url: LOCAL_URL, surface: "local", auth: "oauth", run: "url", credentials: "flags" },
  { url: LOCAL_URL, surface: "local", auth: "oauth", run: "url", credentials: "env" },
];
const label = (i: InstallInput) => i.surface === "hosted" ? `hosted ${i.auth}` : `local ${i.run} ${i.credentials}`;
const isStdio = (i: InstallInput) => i.surface === "local" && i.run === "stdio";
const byId = (list: Client[], id: string) => list.find((c) => c.id === id)!;

// The package started by the client, with the URL's selection.
function stdioEntry(env: boolean) {
  return {
    command: "npx",
    args: ["-y", "@cloudinary/mcp", "start", "--select", "core,fl_dynamic/f_csv", ...(env ? [] : FLAGS)],
    ...(env ? { env: { CLOUDINARY_URL: KEY_URL } } : {}),
  };
}

// The server entry each case should produce.
function expected(i: InstallInput) {
  if (i.surface === "hosted") {
    return { url: HOSTED_URL, ...(i.auth === "key" ? { headers: { "cloudinary-url": KEY_URL } } : {}) };
  }
  if (i.run === "stdio") return stdioEntry(i.credentials === "env");
  return { url: LOCAL_URL, ...(i.credentials === "headers" ? { headers: LOCAL_HEADERS } : {}) };
}

// Splits a shell command the way sh would, for the quoting shellQuote writes.
function shellWords(cmd: string): string[] {
  const words: string[] = [];
  const re = /'((?:[^']|'\\'')*)'|(\S+)/g;
  for (const m of cmd.matchAll(re)) words.push(m[1] !== undefined ? m[1].replaceAll(`'\\''`, "'") : m[2]!);
  return words;
}

// Text outside single quotes, where the shell would act on < > $.
const unquoted = (cmd: string) => cmd.replace(/'(?:[^']|'\\'')*'/g, "");

describe("clients", () => {
  for (const i of inputs) {
    describe(label(i), () => {
      const list = clients(i);
      const want = expected(i);

      test("every client, in order", () => {
        expect(list.map((c) => c.id)).toEqual(ORDER);
        for (const c of list) expect(c.steps.length).toBeGreaterThan(0);
      });

      test("JSON configs hold the server entry", () => {
        expect(JSON.parse(byId(list, "cursor").code)).toEqual({ mcpServers: { Cloudinary: want } });
        expect(JSON.parse(byId(list, "other").code)).toEqual({ mcpServers: { Cloudinary: want } });
        const type = isStdio(i) ? "stdio" : "http";
        expect(JSON.parse(byId(list, "vscode").code)).toEqual({ servers: { Cloudinary: { type, ...want } } });
      });

      test("install links decode to the same config", () => {
        const cursor = new URL(byId(list, "cursor").link!);
        expect(cursor.protocol).toBe("cursor:");
        expect(cursor.searchParams.get("name")).toBe("Cloudinary");
        expect(JSON.parse(atob(cursor.searchParams.get("config")!))).toEqual(want);
        const vscode = byId(list, "vscode").link!;
        expect(vscode.startsWith("vscode:mcp/install?")).toBe(true);
        const type = isStdio(i) ? "stdio" : "http";
        expect(JSON.parse(decodeURIComponent(vscode.slice("vscode:mcp/install?".length))))
          .toEqual({ name: "Cloudinary", type, ...want });
      });

      test("Codex TOML has the expected keys", () => {
        const parsed = Bun.TOML.parse(byId(list, "codex").code) as { mcp_servers: { Cloudinary: unknown } };
        const { headers, ...rest } = want as { headers?: Record<string, string> };
        expect(parsed.mcp_servers.Cloudinary).toEqual(headers ? { ...rest, http_headers: headers } : rest);
      });

      test("shell commands quote their values and give back the same words", () => {
        for (const id of ["claude-code", "gemini"]) {
          const cmd = byId(list, id).code;
          expect(unquoted(cmd)).not.toMatch(/[<>$]/);
          const words = shellWords(cmd);
          const cli = id === "claude-code" ? "claude" : "gemini";
          if (isStdio(i)) {
            const w = want as { command: string; args: string[]; env?: Record<string, string> };
            const env = w.env ? ["-e", `CLOUDINARY_URL=${KEY_URL}`] : [];
            const command = cli === "gemini" ? ["npx", "--"] : ["--", "npx"];
            expect(words).toEqual([cli, "mcp", "add", "cloudinary", ...env, ...command, ...w.args]);
          } else {
            const headers = Object.entries((want as { headers?: Record<string, string> }).headers ?? {}).flatMap(([k, v]) => ["--header", `${k}: ${v}`]);
            expect(words).toEqual([cli, "mcp", "add", "--transport", "http", "cloudinary", i.url, ...headers]);
          }
        }
      });

      test("the URL is kept as given", () => {
        const withUrl = list.filter((c) => c.code.includes(i.url)).map((c) => c.id);
        if (isStdio(i)) expect(withUrl).toEqual([]);
        else if (i.surface === "local") expect(withUrl).toEqual(ORDER.filter((id) => id !== "claude-desktop"));
        else expect(withUrl).toEqual(ORDER);
      });

      test("headers only with an API key, or with local headers", () => {
        const name = i.surface === "hosted" ? "cloudinary-url" : "api-key";
        const sent = list.filter((c) => c.code.includes(`"${name}"`) || c.code.includes(`${name}: `)).map((c) => c.id);
        const sends = i.surface === "hosted" ? i.auth === "key" : i.run === "url" && i.credentials === "headers";
        expect(sent).toEqual(sends ? ["cursor", "vscode", "claude-code", "chatgpt", "codex", "gemini", "other"] : []);
      });

      test("Claude Desktop starts the package when local", () => {
        if (i.surface === "hosted") return;
        const desktop = JSON.parse(byId(list, "claude-desktop").code).mcpServers.Cloudinary;
        expect(desktop).toEqual(stdioEntry(i.credentials === "env"));
      });
    });
  }

  test("the selection header note uses the URL's selection", () => {
    const other = byId(clients({ url: HOSTED_URL, surface: "hosted", auth: "oauth", run: "stdio", credentials: "flags" }), "other");
    expect(other.note).toBe("For a client that cannot change the URL, send the selection as a header instead: cloudinary-select: core,fl_dynamic/f_csv");
    const plain = byId(clients({ url: "https://mcp.example.com/mcp", surface: "hosted", auth: "oauth", run: "stdio", credentials: "flags" }), "other");
    expect(plain.note).toBeUndefined();
  });

  test("a URL with shell characters stays one quoted word", () => {
    const url = "https://mcp.example.com/mcp?select=core&x=$HOME";
    const cmd = byId(clients({ url, surface: "hosted", auth: "oauth", run: "stdio", credentials: "flags" }), "claude-code").code;
    expect(cmd).toContain(`'${url}'`);
    expect(unquoted(cmd)).not.toMatch(/[<>$&]/);
  });
});

describe("start options", () => {
  test("the bare /mcp URL starts the package with no selection", () => {
    const cursor = byId(clients({ url: "http://localhost:2718/mcp", surface: "local", auth: "oauth", run: "stdio", credentials: "env" }), "cursor");
    expect(JSON.parse(cursor.code).mcpServers.Cloudinary.args).toEqual(["-y", "@cloudinary/mcp", "start"]);
  });
});

describe("serveCommand", () => {
  const local = (credentials: InstallInput["credentials"], url = LOCAL_URL): InstallInput =>
    ({ url, surface: "local", auth: "oauth", run: "url", credentials });

  test("only when clients connect to a local server", () => {
    for (const i of inputs.filter((i) => i.surface === "hosted" || i.run === "stdio")) expect(serveCommand(i)).toBeUndefined();
  });

  test("credentials as headers, params or environment", () => {
    expect(serveCommand(local("headers"))).toBe("npx -y @cloudinary/mcp serve");
    expect(shellWords(serveCommand(local("flags"))!)).toEqual(["npx", "-y", "@cloudinary/mcp", "serve", ...FLAGS]);
    expect(serveCommand(local("env"))).toBe(`CLOUDINARY_URL='${KEY_URL}' npx -y @cloudinary/mcp serve`);
    for (const c of ["headers", "flags", "env"] as const) expect(unquoted(serveCommand(local(c))!)).not.toMatch(/[<>$]/);
  });

  test("passes a port other than 2718", () => {
    expect(serveCommand(local("headers", "http://localhost:3001/mcp"))).toBe("npx -y @cloudinary/mcp serve --port 3001");
  });
});

describe("shellQuote", () => {
  test("leaves plain words and quotes the rest", () => {
    expect(shellQuote("@cloudinary/mcp")).toBe("@cloudinary/mcp");
    expect(shellQuote("<api_key>")).toBe("'<api_key>'");
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });
});

describe("Claude Desktop extension", () => {
  const local: InstallInput = { url: LOCAL_URL, surface: "local", auth: "oauth", run: "stdio", credentials: "flags" };

  test("local: links the release's .mcpb and says it serves the default tools", () => {
    const desktop = byId(clients({ ...local, version: "1.2.3" }), "claude-desktop");
    expect(desktop.link).toBe("https://github.com/cloudinary/mcp/releases/download/v1.2.3/mcp-server.mcpb");
    expect(desktop.note).toContain("default tools");
    expect(desktop.code).toContain("--select");
  });

  test("local by URL keeps the note on its own copy", () => {
    const desktop = byId(clients({ ...local, run: "url", version: "1.2.3" }), "claude-desktop");
    expect(desktop.note).toContain("default tools");
    expect(desktop.note).toContain("its own copy");
  });

  test("no link without a version, and none for hosted", () => {
    expect(byId(clients(local), "claude-desktop").link).toBeUndefined();
    expect(byId(clients({ ...local, url: HOSTED_URL, surface: "hosted", version: "1.2.3" }), "claude-desktop").link).toBeUndefined();
  });
});
