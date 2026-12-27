import { describe, expect, spyOn, test } from "bun:test";
import type { CloudinaryCore } from "../../src/core.ts";
import { ToolCatalog } from "../../src/mcp-server/selection/catalog.ts";
import { trimSdkCode, txReference } from "../../src/mcp-server/txReference.ts";

const block = (tag: string, code: string) => `\`\`\`${tag}\n${code}\n\`\`\``;
const run = [block("nodejs", "node()"), block("react", "react()"), block("vue", "vue()")].join("\n\n");
const page = `# Rules\n\nBefore\n\n${run}\n\n### After\n\nText`;

describe("transformation reference", () => {
  test("leaves out an example given in several languages", () => {
    const { text, languages } = trimSdkCode(page);
    expect(text).toBe("# Rules\n\nBefore\n\n### After\n\nText");
    expect(languages).toEqual(["nodejs", "react", "vue"]);
  });

  test("keeps the requested language, in any case", () => {
    const { text } = trimSdkCode(page, " React ");
    expect(text).toContain(block("react", "react()"));
    expect(text).not.toContain("node()");
    expect(text).toContain("### After");
  });

  test("an unknown language gets the list of languages", () => {
    const text = txReference(page, "cobol");
    expect(text).not.toContain("()");
    expect(text).toContain("Languages: nodejs, react, vue.");
  });

  test("keeps text after a closing fence that has stray characters", () => {
    const broken = page.replace("vue()\n```", "vue()\n```,l_docs/x.mp4)");
    expect(trimSdkCode(broken).text).toBe(trimSdkCode(page).text);
  });

  test.each([
    ["no code", "# Rules\n\nText\n"],
    ["a single tagged block", `Text\n\n${block("url", "w_100")}\n\nText`],
    ["blocks with the same tag", `${block("url", "w_100")}\n\n${block("url", "w_200")}\n`],
    ["untagged blocks", `${block("", "a_90")}\n\n${block("", "w_100")}\n`],
    ["a block that is never closed", `${run}\n\n\`\`\`js\ncode\n\nA rule`],
    ["a missing closing fence before another block", `\`\`\`js\ncode\n\nA rule\n\n${run}`],
    ["an empty page", ""],
  ])("returns the page unchanged with %s", (_name, text) => {
    expect(trimSdkCode(text)).toEqual({ text, languages: [] });
    expect(txReference(text)).toBe(`# Cloudinary Transformation Rules Documentation\n\n${text}`);
  });

  test("the tool returns the page this way", async () => {
    const { tool } = ToolCatalog.load().get("get-tx-reference")!.def as unknown as {
      tool: (client: CloudinaryCore, args: object, ctx: object) => Promise<{ content: { text: string }[] }>;
    };
    const fetched = spyOn(globalThis, "fetch").mockImplementation((async () => new Response(page)) as unknown as typeof fetch);
    try {
      for (const language of [undefined, "react"]) {
        const { content } = await tool({} as CloudinaryCore, { language }, {});
        expect(content[0]!.text).toBe(txReference(page, language));
      }
      expect(fetched).toHaveBeenCalledTimes(2);
    } finally {
      fetched.mockRestore();
    }
  });

  test("handles Windows line endings", () => {
    expect(trimSdkCode(page.replaceAll("\n", "\r\n")).languages).toEqual(["nodejs", "react", "vue"]);
  });
});
