import { describe, expect, test } from "bun:test";
import { createConsoleLogger } from "../../src/mcp-server/console-logger.ts";
import { createServer } from "../../src/mcp-server/selection/generated.ts";

const deps = { logger: createConsoleLogger("error"), dynamic: true };

describe("hand edits of the generated server", () => {
  test("the server returns its tool definitions and client", () => {
    const created = createServer(deps);
    expect(created.toolMap.size).toBeGreaterThan(100);
    expect(typeof created.getClient).toBe("function");
  });

  test("a server without the hand edits is refused", () => {
    const pristine = () => ({ server: {}, tools: [] });
    expect(() => createServer(deps, pristine)).toThrow("lost its hand edits");
  });
});
