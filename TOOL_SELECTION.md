# Tool Selection Guide

The server has well over a hundred tools. Loading all of them into a model's context is rarely what you want. This guide explains how to choose which tools a connection gets, how they are served, and how the person running the server can cap what any connection may ask for.

- [Quick reference](#quick-reference)
- [Where a selection comes from](#where-a-selection-comes-from)
- [Groups: presets, modules, sub-modules](#groups-presets-modules-sub-modules)
- [The selection syntax](#the-selection-syntax)
- [Excluding tools](#excluding-tools)
- [Dynamic mode](#dynamic-mode)
- [Output schemas](#output-schemas)
- [Output format](#output-format)
- [Query parameters](#query-parameters)
- [Headers](#headers)
- [Operator controls](#operator-controls)
- [What overrides what](#what-overrides-what)
- [Errors](#errors)
- [Recipes](#recipes)

## Quick reference

| You want | URL |
|---|---|
| The default set (`core`) | `/mcp` |
| Every tool | `/mcp/all` |
| One module | `/mcp/video` |
| Several groups | `/mcp/core/video` |
| One part of a module | `/mcp/asset-management:folders` |
| Single tools | `/mcp/op_upload-asset/op_search-assets` |
| Read-only tools only | `/mcp/all/readonly` |
| No deletes | `/mcp/core/x_destructive` |
| Everything, through a few search-and-execute tools | `/mcp/all/fl_dynamic` |
| Lists returned as CSV when that is smaller | `/mcp/core/f_auto` |

Start the HTTP server with `npx @cloudinary/mcp serve` (port 2718 by default) and point your client at one of these URLs, for example `http://localhost:2718/mcp/core/video`.

## Where a selection comes from

| Transport | How tools are chosen | With no selection |
|---|---|---|
| Streamable HTTP (`serve`) | Per request: URL path, query string, headers | `core` |
| stdio and SSE (`start`) | Once, at start-up: `--limit`, `--tool`, `--scope`, `--mode` | every tool |

The path, query and header forms described below apply to `serve`. For `start`, use the [operator controls](#operator-controls): the `--limit` flag takes the same syntax as the path.

## Groups: presets, modules, sub-modules

A **preset** is a curated list. A **module** is one product area. A **sub-module** is one part of a module. A tool can belong to more than one module.

### Presets

| Preset | Contents |
|---|---|
| `core` | Upload, asset management, tags and metadata, folders, search, usage, collections, image and video generation. The default. |
| `all` | Every tool. |

### Modules

| Module | Sub-modules |
|---|---|
| `asset-management` | `upload`, `assets`, `asset_metadata`, `asset_relations`, `folders`, `search`, `usage`, `collections`, `generation`, `tasks`, `video_generate`, `image_to_video_prompts` |
| `environment-config` | `upload_presets`, `upload_mappings`, `streaming_profiles`, `transformations`, `triggers` |
| `structured-metadata` | `metadata_fields`, `metadata_rules` |
| `analysis` | `analysis`, `tasks` |
| `media-generation` | `generation`, `tasks` |
| `video` | `video_canvas`, `live_stream`, `video_generate`, `image_to_video_prompts`, `ai_video_analysis`, `video_elements` |

To see exactly which tools a selection serves, connect to it and list the tools, or use `search_tools` in [dynamic mode](#dynamic-mode).

### Tiers

Every tool is in one tier, taken from its annotations:

| Tier | Meaning |
|---|---|
| read | Does not change anything |
| write | Creates or changes data |
| destructive | Deletes or overwrites data |

## The selection syntax

A selection is a list of **components** separated by `/`. Each component is a list of **items** separated by `,`.

```
/mcp/core/video,x_destructive/fl_dynamic
     └┬─┘ └────────┬────────┘ └───┬───┘
   component   component      component
```

### Items

| Item | Meaning | Example |
|---|---|---|
| plain word | A preset, a module, or `module:sub-module` | `core`, `video`, `video:live_stream` |
| `readonly` | Keep only read-only tools (same as `x_write`) | `all/readonly` |
| `t_<preset>` | A preset | `t_core` |
| `m_<module>` | A module or `module:sub-module` | `m_video`, `m_video:live_stream` |
| `op_<tool>` | One tool | `op_upload-asset` |
| `x_<name>` | Exclude a tier, a sub-module or a tool | `x_destructive`, `x_collections`, `x_delete-asset` |
| `fl_<flag>` | A flag; join several with `.` | `fl_dynamic`, `fl_dynamic:1.inline_schemas` |
| `f_<format>` | Output format of list results | `f_csv`, `f_auto` |

The keyed forms (`t_`, `m_`) and the plain words select the same thing. Use the keys when you want to be explicit.

### Rules

- **Components add up.** `/mcp/core/video` serves the tools of `core` and the tools of `video`.
- **One selecting item per component.** A component holds at most one preset, module or tool. `/mcp/core,video` is an error; write `/mcp/core/video`.
- **Names are forgiving.** Matching ignores case and treats `_` and `-` as the same: `Asset_Management`, `asset-management` and `ASSET-MANAGEMENT` are one module, and `op_upload_asset` is `upload-asset`.
- **Unknown names are errors.** A typo returns HTTP 400 with the list of valid names, not a silently smaller tool list.
- **No selection means `core`.** Excludes, flags and formats alone do not replace the default: `/mcp/readonly` is the read-only part of `core`.

## Excluding tools

`x_` removes tools. It takes:

| Value | Removes |
|---|---|
| `write` | Everything that is not read-only. `readonly` is the short form. |
| `destructive` | Tools that delete or overwrite |
| a sub-module (`live_stream` or `video:live_stream`) | That sub-module's tools |
| a tool name | That tool |

An exclude cannot name a whole module; leave the module out of the selection instead.

Where the exclude sits decides what it applies to:

| URL | Result |
|---|---|
| `/mcp/core/video,readonly` | All of `core`, plus the read-only tools of `video` |
| `/mcp/core/video/readonly` | The read-only tools of `core` and `video` |

Inside a component that selects something, an exclude applies to that component only. In a component of its own, it applies to the whole selection.

## Dynamic mode

In dynamic mode the server does not list the selected tools. It lists a few fixed tools that search, describe and execute them. The model pays for a tool's schema only when it needs that tool.

Turn it on with the `dynamic` flag. An optional level chooses the layout:

| Flag | Tools listed | Use when |
|---|---|---|
| `fl_dynamic:1` | `cloudinary` (with `action`: `search`, `describe` or `execute`) | The client has a tight tool budget |
| `fl_dynamic:2` or `fl_dynamic` | `search_tools`, `describe_tool`, `execute_read`, `execute_write`, `execute_destructive` | The client approves tool calls by tool; reads can be auto-approved and deletes always confirmed |
| `fl_dynamic:3` | `search_tools`, `describe_tool`, `execute` | You want the smallest familiar layout |

At level 2 an executor is listed only if the selection has tools of its tier, and each executor refuses tools of another tier. `/mcp/all/readonly/fl_dynamic` lists `search_tools`, `describe_tool` and `execute_read`.

If the flag is given more than once, the last level wins.

### How a model uses it

1. `search_tools` with optional `search_terms`. Each result has the tool `name`, a one-paragraph `description`, its `modules`, and `execute_with`, the executor to call.
2. `describe_tool` with `tool_names` for the full description and input schema.
3. The executor with `name` and `arguments`.

The server's instructions tell the model to follow these steps.

### Mixing listed and dynamic tools

Put `fl_dynamic` inside a component to serve only that component through the dynamic tools:

```
/mcp/core/video,fl_dynamic
```

`core` is listed as usual; the `video` tools that are not already in `core` are reached through `search_tools`. In a component of its own (`/mcp/core/video/fl_dynamic`), the flag applies to the whole selection.

### Inline schemas

With `fl_dynamic.inline_schemas`, the first 5 results of a search that has terms include their input schema, which often saves the `describe_tool` call.

### Flags

| Flag | Effect |
|---|---|
| `dynamic[:1-3]` | Dynamic mode, see above |
| `inline_schemas` | Search results carry input schemas |
| `output_schemas` | Listed tools declare an output schema and return `structuredContent`, see [Output schemas](#output-schemas) |
| `code` | Reserved. Not available in this server; requesting it is an error. |
| `public`, `insiders` | Accepted, reserved for deployments that embed this server. No effect here. |

## Output schemas

With `fl_output_schemas`, each listed tool that returns JSON declares an `outputSchema`, and its result carries the same JSON as `structuredContent` next to the text. Use it for clients that run code over tools (code mode, programmatic tool calling) and type each tool's result from its output schema. Not every such client reads it.

It is off by default because it roughly doubles the size of the tool list.

| Selection | Result |
|---|---|
| `/mcp/core/fl_output_schemas` | `core`, with output schemas |
| `/mcp/all/readonly/fl_output_schemas` | Every read-only tool, with output schemas |
| `?features=output_schemas` | The same flag as a query parameter |
| `serve --features output_schemas` | On for every connection |

- Tools that return a file (`download-asset-backup`, `generate-archive`) and `get-tx-reference`, which returns documentation text, declare none.
- A failed call is returned as an error with its message as text, without `structuredContent`.
- `list-` and `search-` tools declare one only with the JSON format; with `f_csv` or `f_auto` their result may be CSV.
- Tools reached through [dynamic mode](#dynamic-mode) declare none.
- A result that does not match its schema is still returned; the server logs a warning. A successful result that is not JSON is given as its text.

## Output format

Tools whose name starts with `list-` or `search-` can return CSV instead of JSON. A table of assets in CSV is typically 25-40% smaller than the same JSON.

| Item | Result |
|---|---|
| `f_json` | JSON. The default. |
| `f_csv` | CSV whenever the result contains a list |
| `f_auto` | CSV only when it pays off: the JSON is at least 2,000 characters, has at least 5 rows, and the CSV is at most 70% of its size |

CSV output looks like this. Fields outside the list become `#` lines, nested objects become dotted columns, and arrays are joined with `;`:

```
# next_cursor: 8c452e11
# resources: 3 rows
public_id,format,bytes,tags,context.custom.alt
shoes/red,jpg,48211,sale;summer,Red shoes
shoes/blue,jpg,51090,,
shoes/green,png,120344,new,"Green shoes, side view"
```

Errors, results without a list and all other tools are returned unchanged. If the format is given more than once, the last one wins. An unknown format is an error.

## Query parameters

The query string continues the path: both are read as one selection, path first.

Either pass the syntax itself:

```
/mcp?select=core/video,readonly
```

or use plain parameters, each taking a comma-separated list:

| Parameter | Same as | Example |
|---|---|---|
| `preset` | `t_` | `?preset=all` |
| `modules` | `m_` | `?modules=video,analysis` |
| `tools` | `op_` | `?tools=upload-asset,search-assets` |
| `exclude` | `x_` in its own component | `?exclude=destructive` |
| `readonly` | `readonly` in its own component | `?readonly=true` |
| `mode` | `fl_` for `dynamic`, `dynamic:<level>` | `?mode=dynamic:1` |
| `features` | `fl_` for `inline_schemas`, `output_schemas` | `?features=inline_schemas` |
| `format` | `f_` | `?format=auto` |

Booleans accept `true`, `1`, `false`, `0`. Because the query continues the path, `/mcp/core?modules=video` is `core` plus `video`.

## Headers

For clients that cannot change the URL, the same parameters exist as headers:

| Header | Same as |
|---|---|
| `cloudinary-select` | `?select=` |
| `cloudinary-preset` | `?preset=` |
| `cloudinary-modules` | `?modules=` |
| `cloudinary-tools` | `?tools=` |
| `cloudinary-exclude` | `?exclude=` |
| `cloudinary-readonly` | `?readonly=` |
| `cloudinary-mcp-mode` | `?mode=` |
| `cloudinary-features` | `?features=` |
| `cloudinary-format` | `?format=` |

Headers behave differently from the query in one way: **when the URL selects tools, headers can only narrow that selection.** The result is the tools that both select.

| URL | Header | Served |
|---|---|---|
| `/mcp` | `cloudinary-modules: video` | `video` (the header is the selection) |
| `/mcp` | `cloudinary-readonly: true` | Read-only tools of `core` |
| `/mcp/all` | `cloudinary-modules: video` | `video` |
| `/mcp/core` | `cloudinary-modules: video` | Only the tools in both `core` and `video` |

This lets a URL handed to a user fix the outer bound while a client setting narrows it. Mode, features and format from headers are read after the URL, so a header's dynamic level or format wins.

## Operator controls

These are set by whoever starts the server and apply to every connection. A request cannot get around them.

| Flag | Environment variable | Effect |
|---|---|---|
| `--limit <selection>` | `CLOUDINARY_MCP_LIMIT` | Tools and flags any request may select, in the selection syntax |
| `--features <list>` | `CLOUDINARY_MCP_FEATURES` | Feature flags turned on for every request (`inline_schemas`, `output_schemas`) |
| `--tool <name>` | | Serve only the named tools (repeatable) |
| `--scope <scope>` | | Serve only tools whose scopes are all allowed |
| `--tool-annotations <hints>` | | Serve only tools whose annotations match |
| `--mode dynamic` | `CLOUDINARY_MCP_MODE=dynamic` | Serve every connection in dynamic mode, level 3 |

A command-line flag takes priority over its environment variable. All of these combine: a tool is served only if every one of them allows it.

### `--limit`

The limit is the outer bound of what can be served.

```bash
# No connection can delete anything
npx @cloudinary/mcp serve --limit all/x_destructive

# A read-only server
npx @cloudinary/mcp start --limit readonly

# stdio server with the read-only part of core
npx @cloudinary/mcp start --limit core/readonly
```

- A request that asks for a tool outside the limit does not get an error; the tool is simply not there. `/mcp/all` on a server limited to `core/x_destructive` serves `core` without its deleting tools.
- If the limit names flags, those are the only flags a request may use. `--limit all/fl_dynamic:2` allows dynamic mode at level 2 only; a request for `fl_dynamic:1` gets `mode_not_available`, and `inline_schemas` is ignored. A limit without flags leaves the flags open.
- A limit does not turn dynamic mode on. It only allows it. Use `--mode dynamic` to force it.
- Dynamic mode is not served when the limit removes all of its tools.
- A limit cannot set an output format.
- An invalid limit stops the server at start-up.

In a client configuration:

```jsonc
{
  "mcpServers": {
    "Cloudinary": {
      "command": "npx",
      "args": ["@cloudinary/mcp", "start", "--limit", "core/x_destructive"],
      "env": { "CLOUDINARY_URL": "cloudinary://API_KEY:API_SECRET@CLOUD_NAME" }
    }
  }
}
```

## What overrides what

From strongest to weakest:

| # | Level | Set by | Can |
|---|---|---|---|
| 1 | The server | The build | Define which tools and modes exist |
| 2 | Operator | `--limit`, `--features`, `--tool`, `--scope`, `--tool-annotations`, `--mode` | Remove tools and flags for every connection; force features and dynamic mode |
| 3 | URL | Path, then query | Select tools, mode, features and format |
| 4 | Headers | `cloudinary-*` | Narrow the URL's tools; select them if the URL selects none; set mode, features and format |
| 5 | Default | | `core`, listed, JSON |

When a lower level asks for something a higher level does not allow:

| Asked for | Outcome |
|---|---|
| A name that does not exist | Error |
| A tool that exists but is not allowed | Left out, no error |
| A mode that is not allowed | Error `mode_not_available` |
| A feature that is not allowed | Ignored |

## Errors

An invalid selection is answered with HTTP 400 before any MCP message is processed:

```json
{
  "error": {
    "code": "unknown_module",
    "message": "Unknown module \"vidio\". Valid modules: asset-management, environment-config, structured-metadata, analysis, media-generation, video",
    "valid": ["asset-management", "environment-config", "structured-metadata", "analysis", "media-generation", "video"]
  }
}
```

| Code | Cause | Example |
|---|---|---|
| `invalid_component` | A word that is not a preset, module or key | `/mcp/nope` |
| `unknown_preset` | `t_` or `preset` with an unknown name | `/mcp/t_nope` |
| `unknown_module` | `m_` or `modules` with an unknown name | `/mcp/m_nope` |
| `unknown_submodule` | A module without that sub-module | `/mcp/video:nope` |
| `unknown_tool` | `op_` or `tools` with an unknown name | `/mcp/op_nope` |
| `unknown_exclude` | `x_` that is not a tier, sub-module or tool | `/mcp/x_video` |
| `unknown_flag` | `fl_`, `mode` or `features` with an unknown name | `/mcp/fl_nope` |
| `invalid_value` | A bad dynamic level, format or boolean | `/mcp/fl_dynamic:4`, `/mcp/f_xml`, `?readonly=yes` |
| `multiple_actions` | Two selecting items in one component | `/mcp/core,video` |
| `conflicting_modes` | More than one mode requested | `/mcp/fl_dynamic.code` |
| `mode_not_available` | A mode the server or its limit does not allow | `/mcp/fl_code` |

## Recipes

| Goal | Selection |
|---|---|
| A DAM assistant that cannot delete | `/mcp/core/x_destructive` |
| A reporting agent | `/mcp/all/readonly/f_auto` |
| A video team | `/mcp/core/video` |
| Live streaming only | `/mcp/video:live_stream` |
| Account setup: presets, metadata fields, triggers | `/mcp/environment-config/structured-metadata` |
| Everything, small context | `/mcp/all/fl_dynamic` |
| Everything, one tool | `/mcp/all/fl_dynamic:1.inline_schemas` |
| Core listed, the rest on demand | `/mcp/core/all,fl_dynamic` |
| Two tools and nothing else | `/mcp/op_upload-asset/op_search-assets` |
| A shared server where nobody deletes | `serve --limit all/x_destructive` |
