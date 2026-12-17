/*
 * Stricli flag definitions for --mode, --limit and --features. Shared between start/serve commands.
 */

export const limitFlag = {
  kind: "parsed" as const,
  brief:
    "Limit the tools and flags any request may select, in the selection syntax (e.g. t_core/x_destructive). Env: CLOUDINARY_MCP_LIMIT.",
  optional: true as const,
  parse: (value: string) => value,
};

export const selectFlag = {
  kind: "parsed" as const,
  brief:
    "Serve this selection, in the syntax of the URL path after /mcp/ (e.g. core,fl_dynamic/f_csv). Env: CLOUDINARY_MCP_SELECT.",
  optional: true as const,
  parse: (value: string) => value,
};

export const featuresFlag = {
  kind: "parsed" as const,
  brief:
    "Turn feature flags on for every request (comma-separated, e.g. inline_schemas). Env: CLOUDINARY_MCP_FEATURES.",
  optional: true as const,
  parse: (value: string) => value.split(",").map((f) => f.trim()),
};

export const modeFlag = {
  kind: "enum" as const,
  brief:
    "Server mode (dynamic: expose search_tools, describe_tool and execute instead of individual tools). Env: CLOUDINARY_MCP_MODE.",
  values: ["dynamic"] as const,
  optional: true as const,
};
