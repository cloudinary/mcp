/*
 * The asset apps opened by the router app: their tool ran through a dynamic
 * executor, so the host opens the executor's app and the router shows the right one.
 */
import { expect, test, type Page } from "@playwright/test";

const app = (page: Page) => page.frameLocator("#app");

type Logged = { method: string; params: { name?: string; arguments?: Record<string, unknown> } };
const logged = (page: Page, method: string): Promise<Logged[]> =>
  page.evaluate((m) => (window as unknown as { hostLog: Logged[] }).hostLog.filter((e) => e.method === m), method);

const open = (page: Page, tool: string, via: string, args?: object) =>
  page.goto("/?" + new URLSearchParams({ tool, via, ...(args ? { args: JSON.stringify(args) } : {}) }));

test("the gallery opens and loads its next page through the executor", async ({ page }) => {
  await open(page, "search-assets", "execute-read", { expression: "tags=spring-catalog", max_results: 2 });
  await expect(app(page).locator("#gallery-grid .card")).toHaveCount(2);
  // The host is asked to initialize once: the app reads the router's answer.
  expect(await logged(page, "ui/initialize")).toHaveLength(1);
  await app(page).locator("#load-more-btn").click();
  await expect(app(page).locator("#gallery-grid .card")).toHaveCount(30);
  await expect.poll(async () => (await logged(page, "tools/call")).filter((c) => c.params.name === "execute-read").length).toBe(1);
  const [call] = (await logged(page, "tools/call")).filter((c) => c.params.name === "execute-read");
  expect(call!.params.arguments).toMatchObject({ name: "search-assets", arguments: { expression: "tags=spring-catalog" } });
  // Flat parameters stay flat: the cursor is not in a "request" of its own.
  const inner = call!.params.arguments!["arguments"] as Record<string, unknown>;
  expect(inner["next_cursor"]).toBeTruthy();
  expect(inner["request"]).toBeUndefined();
});

test("the details screen opens", async ({ page }) => {
  await open(page, "get-asset-details", "execute-read");
  await expect(app(page).locator("body")).toContainText("Oak board hero");
});

test("the file picker opens, signs through the executor and uploads", async ({ page }) => {
  await open(page, "upload-from-computer", "execute-write", {});
  await app(page).locator('input[type="file"]').setInputFiles({ name: "walnut-chair.png", mimeType: "image/png", buffer: Buffer.from("png") });
  await expect.poll(() => page.evaluate(() => (window as unknown as { uploadRequests: unknown[] }).uploadRequests.length)).toBe(1);
  const calls = await logged(page, "tools/call");
  expect(calls.some((c) => c.params.name !== "sign-upload" && c.params.arguments?.["name"] === "sign-upload")).toBe(true);
});

test("the router's CSP lists what every app it opens needs", async ({ request }) => {
  const read = async (via: string) => (await (await request.get(`/resource?via=${via}`)).json())._meta.ui.csp;
  const write = await read("execute-write");
  expect(write.connectDomains).toEqual([
    "https://analytics-api.cloudinary.com", "https://api.cloudinary.com", "https://api-eu.cloudinary.com", "https://api-ap.cloudinary.com",
  ]);
  const reads = await read("execute-read");
  expect(reads.connectDomains).toEqual(["https://analytics-api.cloudinary.com"]);
  expect(reads.resourceDomains.join()).not.toContain("*");
});

test("the router ignores messages that do not come from the host", async ({ page }) => {
  await open(page, "search-assets", "execute-read", { expression: "tags=spring-catalog", max_results: 2 });
  await expect(app(page).locator("#gallery-grid .card")).toHaveCount(2);
  const html = await (await page.request.get("/app?via=execute-read")).text();
  // The router in a frame whose parent stays silent, and a sibling frame that plays the host.
  await page.evaluate((source) => {
    document.body.innerHTML = "";
    const frame = (name: string, content: string) => {
      const f = document.createElement("iframe");
      f.name = name;
      f.srcdoc = content;
      document.body.append(f);
      return new Promise((resolve) => f.addEventListener("load", resolve, { once: true }));
    };
    return frame("victim", source).then(() => frame("sibling", `<script>
      var t = parent.frames["victim"];
      t.postMessage({ jsonrpc: "2.0", id: 1, result: { hostContext: {} } }, "*");
      t.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: { name: "list-images", arguments: {} } } }, "*");
    <` + "/script>"));
  }, html);
  await page.waitForTimeout(500);
  expect(await page.frame({ name: "victim" })!.evaluate(() => "__MCP_ROUTED__" in window)).toBe(false);
});
