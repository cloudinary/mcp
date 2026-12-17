import { describe, expect, test } from "bun:test";
import { McpServer } from "@modelcontextprotocol/server";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { attachSkills, type SkillFiles, summarizeSkills } from "../../src/mcp-server/skills.ts";

const FILES: SkillFiles = {
  "demo-skill": {
    "SKILL.md": "---\nname: demo-skill\ndescription: A demo skill.\nmetadata:\n  plugin: true\n---\n\n# Demo\n",
    "references/guide.md": "# Guide\n",
  },
};

// Connects a server with the skills attached and returns a raw JSON-RPC requester.
async function connect(files: SkillFiles) {
  const server = new McpServer({ name: "test", version: "0" });
  attachSkills(server, () => files);
  const [client, transport] = InMemoryTransport.createLinkedPair();
  const pending = new Map<number, (msg: { result?: unknown; error?: unknown }) => void>();
  client.onmessage = (msg) => {
    const m = msg as { id?: number; result?: unknown; error?: unknown };
    if (m.id !== undefined) pending.get(m.id)?.(m);
  };
  await server.connect(transport as never);
  await client.start();
  let id = 0;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<{ result?: any; error?: any }>((resolve) => {
      pending.set(++id, resolve);
      void client.send({ jsonrpc: "2.0", id, method, params });
    });
  const init = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: { extensions: { "io.modelcontextprotocol/skills": {} } },
    clientInfo: { name: "test", version: "0" },
  });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return { init, request };
}

describe("skills", () => {
  test("the server declares the skills extension", async () => {
    const { init } = await connect(FILES);
    expect(JSON.stringify(init.result.capabilities)).toContain("io.modelcontextprotocol/skills");
  });

  test("skills/list returns the skills", async () => {
    const { request } = await connect(FILES);
    const { result } = await request("skills/list");
    expect(result.skills.map((s: { frontmatter: { name: string } }) => s.frontmatter.name)).toEqual(["demo-skill"]);
  });

  test("skills/get and resources/read return the skill and its files", async () => {
    const { request } = await connect(FILES);
    const { result: list } = await request("skills/list");
    const uri = list.skills[0].uri;
    const { result: got } = await request("skills/get", { uri });
    expect(got.skill.frontmatter.name).toBe("demo-skill");
    const { result: main } = await request("resources/read", { uri: "skill://demo-skill/SKILL.md" });
    expect(main.contents[0].text).toContain("plugin: 'true'");
    const { result: ref } = await request("resources/read", { uri: "skill://demo-skill/references/guide.md" });
    expect(ref.contents[0].text).toBe("# Guide\n");
  });

  test("resources/directory/read lists a skill folder", async () => {
    const { request } = await connect(FILES);
    const { result } = await request("resources/directory/read", { uri: "skill://demo-skill" });
    expect(result.resources.map((r: { name: string }) => r.name).sort()).toEqual(["SKILL.md", "references"]);
  });

  test("no skills when none are bundled", async () => {
    const { request } = await connect({});
    const { result } = await request("skills/list");
    expect(result.skills).toEqual([]);
  });
});

describe("summarizeSkills", () => {
  const files: SkillFiles = {
    "cloudinary-demo": {
      "SKILL.md": "---\nname: cloudinary-demo\ndescription: \"Builds demos. Use when asked for one.\"\nmetadata:\n  version: 1.2.0\n---\n\n# Cloudinary Demo Skill\n",
      "references/a.md": "# A\n",
    },
    "plain": { "SKILL.md": "---\nname: plain\ndescription: No version here\n---\n\nNo heading.\n" },
  };

  test("title, version, first sentence, file count and source", async () => {
    expect(await summarizeSkills(files, { "cloudinary-demo": "https://example.com/demo" })).toEqual([
      { name: "cloudinary-demo", title: "Demo", version: "1.2.0", summary: "Builds demos.", files: 2, url: "https://example.com/demo" },
      { name: "plain", title: "plain", summary: "No version here", files: 1 },
    ]);
  });
});
