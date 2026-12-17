/*
 * Catalog of every tool of the server joined with its grouping.
 */

import type * as z from "zod";
import { createConsoleLogger } from "../console-logger.js";
import type { ToolDefinition } from "../tools.js";
import { Catalog, type Entry } from "./catalog-core.js";
import { createServer } from "./generated.js";

export { type Tier, tierOf } from "./catalog-core.js";

export type AnyToolDefinition = ToolDefinition<z.ZodRawShape | undefined>;

export type CatalogEntry = Entry<AnyToolDefinition>;

export class ToolCatalog extends Catalog<AnyToolDefinition> {
  private static instance: ToolCatalog | undefined;

  // Builds the catalog once from the generated tool definitions.
  static load(): ToolCatalog {
    if (!ToolCatalog.instance) {
      const { toolMap } = createServer({
        logger: createConsoleLogger("error"),
        dynamic: true,
      });
      ToolCatalog.instance = new ToolCatalog(toolMap);
    }
    return ToolCatalog.instance;
  }
}
