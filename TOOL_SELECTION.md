# Tool Selection Guide

The server has well over a hundred tools. Loading all of them into a model's context is rarely what you want. This guide explains how to choose which tools a connection gets, how they are served, and how the person running the server can cap what any connection may ask for.

- [Quick reference](#quick-reference)
- [Building a selection without writing it](#building-a-selection-without-writing-it)
- [Where a selection comes from](#where-a-selection-comes-from)
- [Groups: presets, modules, sub-modules](#groups-presets-modules-sub-modules)
- [The selection syntax](#the-selection-syntax)
- [Excluding tools](#excluding-tools)
- [Dynamic mode](#dynamic-mode)
- [Definition quality](#definition-quality)
- [Flat arguments](#flat-arguments)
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
| The default set | `/mcp` |
| The everyday tools, listed, and nothing else | `/mcp/core` |
| Every tool | `/mcp/all` |
| One module | `/mcp/settings` |
| The tools of an earlier server | `/mcp/video` |
| Several groups | `/mcp/core/video` |
| One part of a module | `/mcp/assets:folders` |
| Single tools | `/mcp/op_upload-asset/op_search-assets` |
| Read-only tools only | `/mcp/all/readonly` |
| No destructive tools (delete, overwrite, upload) | `/mcp/core/-destructive` |
| Everything except one module | `/mcp/all/-m_analysis` |
| Everything, through a few search-and-execute tools | `/mcp/all/fl_dynamic` |
| Shorter tool definitions, fewer tokens | `/mcp/core/q_auto` |
| Lists returned as CSV when that is smaller | `/mcp/core/f_auto` |

Start the HTTP server with `npx @cloudinary/mcp serve` (port 2718 by default) and point your client at one of these URLs, for example `http://localhost:2718/mcp/core/video`.

## Building a selection without writing it

You do not have to write a selection by hand.

- **The server's home page.** `serve` has a configuration page at its root, `http://localhost:2718/`. Pick a preset, or switch whole modules, sub-modules and single tools between listed, on demand and off. Drag the bars on the selected preset, or the steps under Context cost, to set the [level](#definition-quality) of every tool, or the bars next to a module, sub-module or tool to set its own; a tool's details show what the model does not get as faded text. The page writes the shortest URL that serves your choice, checks it with the server's own parser, and gives the configuration for each client. It also opens on an existing selection: `http://localhost:2718/#/mcp/core/video`.
- **The `configure-mcp` tool.** Ask the assistant which tools the connection has. The tool answers with the server URL, the listed tools and the tools found through search. A client that renders MCP Apps shows the same page inside the chat; any other client gets a link to it. The tools cannot be changed from the chat: copy the new URL or configuration into the client and reconnect. `configure-mcp` is listed in `all` and found through search in `default`.

## Where a selection comes from

| Transport | How tools are chosen | With no selection |
|---|---|---|
| Streamable HTTP (`serve`) | Per request: URL path, query string, headers | `default` |
| stdio (`start`) | Once, at start-up: `--select`, `--limit`, `--tool`, `--scope`, `--mode` | `default` |

The path, query and header forms described below apply to `serve`. For `start`, `--select` (or `CLOUDINARY_MCP_SELECT`) takes the part of the path after `/mcp/` and serves exactly what that URL would: `start --select core,fl_dynamic/f_csv` is `/mcp/core,fl_dynamic/f_csv`, and `start --select default` is `/mcp`. The [operator controls](#operator-controls) still apply on top of it.

## Groups: presets, modules, sub-modules

A **preset** is a named selection. A **module** is one product area. A **sub-module** is one part of a module. Each tool is in exactly one sub-module.

### Presets

| Preset | Contents |
|---|---|
| `core` | Upload, asset management, tags and metadata, folders, search, usage, collections, image and video generation. |
| `default` | `core` listed, and every other tool through the [dynamic tools](#dynamic-mode). The default. |
| `essentials` | The 21 most used tools listed, and every other tool through the dynamic tools. A shorter list than `default`. |
| `all` | Every tool. |
| `claude` | `default` without the `generation` module. |
| `chatgpt` | `core`. No dynamic tools. |

Each server that preceded this one has a preset with the same tools:

| Preset | Contents |
|---|---|
| `asset-management` | `assets`, `collections`, `transformations` without `named`, `generation:image`, `generation:video`, `settings:usage` |
| `environment-config` | `settings` without `usage` and `mcp`, `transformations:named`, `video:streaming-profiles` |
| `structured-metadata` | `structured-metadata` |
| `analysis` | `analysis` without `video` |
| `media-generation` | `generation` without `video` and `video-prompts` |
| `video` | `video` without `streaming-profiles`, `generation:video`, `generation:video-prompts`, `analysis:video` |

These presets are written over modules, so they gain a tool when one of their modules does. A new sub-module joins the preset that has the rest of its module.

### Modules

| Module | Sub-modules |
|---|---|
| `assets` | `upload`, `manage`, `metadata`, `relations`, `folders`, `search`, `export` |
| `collections` | `manage`, `assets`, `public-pages` |
| `structured-metadata` | `fields`, `rules` |
| `transformations` | `delivery`, `named` |
| `generation` | `image`, `video`, `video-prompts` |
| `analysis` | `image`, `video` |
| `video` | `live-streams`, `canvas`, `elements`, `streaming-profiles` |
| `settings` | `upload-presets`, `upload-mappings`, `triggers`, `usage`, `mcp` |

`video`, `analysis` and `structured-metadata` name both a preset and a module. A plain word is the preset; `m_` is the module:

| URL | Serves |
|---|---|
| `/mcp/video` | The `video` preset, the tools of the earlier video server |
| `/mcp/m_video` | The `video` module |

To see exactly which tools a selection serves, connect to it and list the tools, or use `search-tools` in [dynamic mode](#dynamic-mode).

### Tiers

Every tool is in one tier, taken from its annotations:

| Tier | Meaning |
|---|---|
| read | Does not change anything |
| write | Creates or changes data |
| destructive | Deletes or overwrites data. Besides the delete tools this includes upload, rename, update and upload signing, which can replace an existing asset |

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
| plain word | A preset, else a module or `module:sub-module` | `core`, `settings`, `video:live-streams` |
| `readonly` | Keep only read-only tools (same as `x_write`) | `all/readonly` |
| `t_<preset>` | A preset | `t_core` |
| `m_<module>` | A module or `module:sub-module` | `m_video`, `m_video:live-streams` |
| `op_<tool>` | One tool | `op_upload-asset` |
| `x_<item>` | Exclude a tier, or any item that selects tools | `x_destructive`, `x_m_video`, `x_delete-asset` |
| `-<item>` | The same as `x_<item>` | `-destructive`, `-m_video` |
| `fl_<flag>` | A flag; join several with `.` | `fl_dynamic`, `fl_dynamic:1.inline_schemas` |
| `f_<format>` | Output format of list results | `f_csv`, `f_auto` |
| `q_<quality>` | How much of each tool definition is served | `q_auto`, `q_auto:eco`, `q_max` |
| `op_<tool>.<parameter>` | One parameter, only together with a `q_` | `op_search-assets.expression,q_max` |

The keyed forms (`t_`, `m_`) and the plain words select the same thing. Use the keys when you want to be explicit.

### Rules

- **Components add up.** `/mcp/core/video` serves the tools of `core` and the tools of `video`.
- **One selecting item per component.** A component holds at most one preset, module or tool. `/mcp/core,video` is an error; write `/mcp/core/video`.
- **Names are forgiving.** Matching a preset, module, tool, parameter, flag or value ignores case, `_` and `-`: `Asset_Management`, `asset-management` and `assetManagement` are one preset, `op_uploadAsset` is `upload-asset`, and `fl_inlineSchemas` is `fl_inline_schemas`.
- **Unknown names are errors.** A typo returns HTTP 400 with the list of valid names, not a silently smaller tool list.
- **No selection means `default`.** Excludes, flags, formats and qualities alone do not replace the default: `/mcp/readonly` is the read-only part of `default`.
- **Listed wins.** A tool that one component lists and another serves dynamically is listed: `/mcp/default/video` lists `core` and `video`, and leaves the rest to the dynamic tools.

## Excluding tools

`x_` removes tools. A minus sign is the short form: `-destructive` is `x_destructive`. It takes a tier, or anything a selection can include:

| Value | Removes |
|---|---|
| `write` | Everything that is not read-only. `readonly` is the short form. |
| `destructive` | The destructive tier: tools that delete or overwrite, including upload, rename and update |
| a keyed item (`t_video`, `m_video`, `m_video:live-streams`, `op_delete-asset`) | That preset, module, sub-module or tool |
| a plain word | The preset of that name, else the module, else the tool |

A sub-module is excluded by its full name, `x_video:live-streams`; the sub-module name alone is an error.

Where a preset and a module share a name, the key says which one is removed:

| URL | Result |
|---|---|
| `/mcp/all/x_video` | Everything except the `video` preset |
| `/mcp/all/x_m_video` | Everything except the `video` module |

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
| `fl_dynamic:2` or `fl_dynamic` | `search-tools`, `describe-tool`, `execute-read`, `execute-write`, `execute-destructive` | The client approves tool calls by tool; reads can be auto-approved and destructive calls always confirmed |
| `fl_dynamic:3` | `search-tools`, `describe-tool`, `execute` | You want the smallest familiar layout |

At level 2 an executor is listed only if the selection has tools of its tier, and each executor refuses tools of another tier. `/mcp/all/readonly/fl_dynamic` lists `search-tools`, `describe-tool` and `execute-read`.

If the flag is given more than once, the last level wins.

### How a model uses it

1. `search-tools` with optional `search_terms`. Its description names the modules and sub-modules it covers, and a search with no match answers with them. Each result has the tool `name`, a one-paragraph `description`, its `module` (for example `video:streaming-profiles`), and `execute_with`, the executor to call.
2. `describe-tool` with `tools` for the description and input schema. `parameters` returns only the parameters it names:

   ```json
   { "tools": [
     { "name": "asset-rename" },
     { "name": "upload-asset", "parameters": ["eager", "tags"] }
   ] }
   ```

   `quality` (`max`, `auto:best`, `auto:good`, `auto:eco`) sets how much is returned for that entry of that call. Without it, `parameters` are returned in full, a dynamic tool at its own [level](#definition-quality), and a listed tool one step above the list: at `eco` when it is listed at `low`, at `good` when it is listed at `eco`, and in full otherwise.
3. The executor with `name` and `arguments`.

The server's instructions tell the model to follow these steps. `search-tools`, `describe-tool` and the executors also take a tool name in another style (`asset_rename`, `assetRename`) or with a client's prefix (`mcp__cld__asset-rename`).

### Mixing listed and dynamic tools

Put `fl_dynamic` inside a component to serve only that component through the dynamic tools:

```
/mcp/core/video,fl_dynamic
```

`core` is listed as usual; the `video` tools that are not already in `core` are reached through `search-tools`. In a component of its own (`/mcp/core/video/fl_dynamic`), the flag applies to the whole selection.

The `default` preset is built this way: it is `/mcp/core/all,fl_dynamic`. For the same tools with nothing dynamic, use `/mcp/core`.

### Inline schemas

With `inline_schemas`, the best results of a search that has terms include their input schema, which often saves the `describe-tool` call. A value sets how many:

| Flag | Results with a schema |
|---|---|
| `fl_inline_schemas` | The first 5, unless the operator sets another number |
| `fl_inline_schemas:3` | The first 3; any whole number from 1 to 9999 |
| `fl_inline_schemas:all` | Every result |

When the operator sets a number with [`--features`](#operator-controls), `fl_inline_schemas` without a value uses that number. A number or `all` in the request still wins.

The schemas follow the tool's [quality](#definition-quality). Use `all` with specific search terms or with `q_auto:eco`: a vague search over every tool can return about 100,000 tokens of full schemas. If the flag is given more than once, the last one wins.

### Flags

| Flag | Effect |
|---|---|
| `dynamic[:1-3]` | Dynamic mode, see above |
| `inline_schemas[:<n>\|all]` | Search results carry input schemas, see [Inline schemas](#inline-schemas) |
| `output_schemas` | Listed tools declare an output schema and return `structuredContent`, see [Output schemas](#output-schemas) |
| `code` | Reserved. Not available in this server; requesting it is an error. |
| `public` | For a deployment that requires sign-in: the tool list is served without it, and calling a tool still needs it. No effect on `start` and `serve`. |
| `insiders` | Accepted, reserved for deployments that embed this server. No effect here. |

## Definition quality

Most of what a tool list costs is parameter descriptions. `q_` sets how much of each tool definition the model gets:

| Item | The model gets | `core`, about |
|---|---|---|
| `q_max`, or no `q_` | The complete definition | 56,000 tokens |
| `q_auto:best` | Every parameter, with the first sentence of its text | 32,000 |
| `q_auto` or `q_auto:good` | Every parameter, with a sentence only where the model writes free text | 22,000 |
| `q_auto:eco` | Mandatory and common parameters, and the names of the others | 11,000 |
| `q_auto:low` | Name and summary | 5,000 |

Below `q_max`, a tool keeps only the first paragraph of its own description. Add `:description` to keep all of it, with the parameters still at the level:

| Item | The model gets | `core`, about |
|---|---|---|
| `q_auto:best:description` | `best`, with complete tool descriptions | 38,000 tokens |
| `q_auto:description` or `q_auto:good:description` | `good`, with complete tool descriptions | 28,000 |
| `q_auto:eco:description` | `eco`, with complete tool descriptions | 18,000 |
| `q_auto:low:description` | Name and complete description, no parameters | 12,000 |

The rest of a description can hold warnings, required steps and syntax, for example that a delete is permanent, or how to write a search expression.

The names follow [`q_auto` for images](https://cloudinary.com/documentation/image_optimization#automatic_quality_selection_q_auto), but here `q_` shortens tool definitions only; it does not change any image or video. `q_max` exists only here.

`q_auto` never changes what a tool can do. Calls are checked against the complete definition, so a parameter the model was not shown still works. The model reads the rest with [`describe-tool`](#how-a-model-uses-it), which is listed whenever a listed tool is shortened (at `fl_dynamic:1` it is `cloudinary` with the action `describe`). A shortened tool refuses a parameter it does not have and answers with the valid names. A client that sends only the parameters it was shown needs `q_auto` or a higher level for listed tools.

### Where it applies

| Selection | Result |
|---|---|
| `/mcp/core/q_auto` | Every tool of the connection at `good` |
| `/mcp/q_auto:eco` | The default, listed and dynamic tools, at `eco` |
| `/mcp/core,q_auto:eco/all,fl_dynamic` | Only `core` is shortened |
| `/mcp/core/assets,q_auto:eco` | `core`, with its `assets` tools at `eco` |
| `/mcp/core/op_upload-asset,q_max/q_auto:eco` | `core` at `eco`, with `upload-asset` in full |
| `/mcp/core/op_search-assets.expression,q_max/q_auto` | One parameter in full |
| `/mcp/core/op_upload-asset.eager,q_auto:low` | One parameter hidden |
| `/mcp/core/op_search-assets,q_auto:eco:description/q_auto:eco` | `core` at `eco`, with the complete description of one tool |

The most specific level wins: a parameter, then `op_<tool>` with its own `q_`, then a preset or module, then a `q_` in a component of its own.

- When two presets or modules serve a tool, the last one sets its level, and whether it keeps its complete description. One without `q_` sets the level of the whole selection, so `/mcp/assets,q_auto:eco/core` is the same as `/mcp/core`. A tool that is both listed and dynamic gets the level of the component that lists it.
- Otherwise the last value wins, and a header wins over the URL at the same step only: `cloudinary-quality: max` undoes `/mcp/core/q_auto:eco`, but not `/mcp/core,q_auto:eco`.
- `op_<tool>.<parameter>` needs a `q_` and never adds a tool. It takes the parameter's name alone: `eager`, and no `:description`.

For dynamic tools the level sets what `describe-tool` and [inline schemas](#inline-schemas) return; a search result without a schema is the same at every level. There, `low` is the same as `eco`.

[Output schemas](#output-schemas) are not shortened and cancel most of the saving.

## Flat arguments

Every tool shows its parameters at one level, listed or dynamic, whatever the selection. The parameters of the request body are next to the others:

```json
{ "asset_id": "abc", "tags": "a" }
```

Earlier versions showed the body as an object of its own (`request`, `ResourceUpdateRequest`, ...). Calls written that way still work and send the same request:

```json
{ "asset_id": "abc", "ResourceUpdateRequest": { "tags": "a" } }
```

- The two forms can be combined in one call. A parameter given in both with different values is refused.
- A body parameter whose name the tool already uses stays in its object: `transformation` of `create-transformation`, `name` of `update-upload-preset`, `external_id` of `update-metadata-field`.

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
| `features` | `fl_` for `inline_schemas`, `output_schemas` | `?features=inline_schemas:3` |
| `format` | `f_` | `?format=auto` |
| `quality` | `q_` in its own component | `?quality=auto:eco` |

Booleans accept `true`, `1`, `false`, `0`. Because the query continues the path, `/mcp/core?modules=video` is `core` plus the `video` module.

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
| `cloudinary-quality` | `?quality=` |

Headers behave differently from the query in one way: **when the URL selects tools, headers can only narrow that selection.** The result is the tools that both select.

| URL | Header | Served |
|---|---|---|
| `/mcp` | `cloudinary-modules: video` | The `video` module (the header is the selection) |
| `/mcp` | `cloudinary-readonly: true` | Read-only tools of `default` |
| `/mcp/all` | `cloudinary-modules: video` | The `video` module |
| `/mcp/core` | `cloudinary-modules: generation` | Only the tools in both `core` and `generation` |

This lets a URL handed to a user fix the outer bound while a client setting narrows it. Mode, features, format and quality from headers are read after the URL, so a header's dynamic level, format or quality of the whole selection wins.

## Operator controls

These are set by whoever starts the server and apply to every connection. A request cannot get around them.

| Flag | Environment variable | Effect |
|---|---|---|
| `--limit <selection>` | `CLOUDINARY_MCP_LIMIT` | Tools and flags any request may select, in the selection syntax |
| `--features <list>` | `CLOUDINARY_MCP_FEATURES` | Feature flags turned on for every request (`inline_schemas`, `output_schemas`). `inline_schemas:<n>` also sets the number for requests that give none |
| `--tool <name>` | | Serve only the named tools (repeatable) |
| `--scope <scope>` | | Serve only tools whose scopes are all allowed |
| `--tool-annotations <hints>` | | Serve only tools whose annotations match |
| `--mode dynamic` | `CLOUDINARY_MCP_MODE=dynamic` | Serve every connection in dynamic mode, level 3 |

A command-line flag takes priority over its environment variable. All of these combine: a tool is served only if every one of them allows it.

### `--limit`

The limit is the outer bound of what can be served.

```bash
# No connection gets a destructive tool
npx @cloudinary/mcp serve --limit all/x_destructive

# A read-only server
npx @cloudinary/mcp start --limit readonly

# stdio server with the read-only part of core
npx @cloudinary/mcp start --limit core/readonly
```

On the command line, write excludes with `x_`, not with a minus sign: a value that starts with `-` is read as a flag.

- A request that asks for a tool outside the limit does not get an error; the tool is simply not there. `/mcp/all` on a server limited to `core/x_destructive` serves `core` without its destructive tools.
- `default` reaches every tool, so it does not narrow a limit. Use `core` to limit a server to the everyday tools.
- If the limit names flags, those are the only flags a request may use. `--limit all/fl_dynamic` allows dynamic mode at any level. `--limit all/fl_dynamic:2` allows it at level 2 only; a request for `fl_dynamic:1` gets `mode_not_available`. In both, `inline_schemas` is ignored. A limit without flags leaves the flags open.
- The `default` preset adapts to the limit: its dynamic part is served at a level the limit allows (the first one named, when level 2 is not among them), and left out when the limit allows no dynamic level. A dynamic flag in the request itself does not adapt; it gets `mode_not_available`.
- A limit does not turn dynamic mode on. It only allows it. Use `--mode dynamic` to force it.
- Dynamic mode is not served when the limit removes all of its tools.
- A limit cannot set an output format, a quality or a value for `inline_schemas`.
- An invalid or empty limit stops the server at start-up.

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
| 3 | URL | Path, then query | Select tools, mode, features, format and quality |
| 4 | Headers | `cloudinary-*` | Narrow the URL's tools; select them if the URL selects none; set mode, features, format and quality |
| 5 | Default | | `default` (`core` listed, the rest dynamic), JSON |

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
    "message": "Unknown module \"vidio\". Valid modules: assets, collections, structured-metadata, transformations, generation, analysis, video, settings",
    "valid": ["assets", "collections", "structured-metadata", "transformations", "generation", "analysis", "video", "settings"]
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
| `unknown_parameter` | `op_<tool>.<parameter>` with a parameter the tool does not have | `/mcp/op_upload-asset.nope,q_max` |
| `unknown_exclude` | `x_` that is not a tier, preset, module, sub-module or tool | `/mcp/x_live-streams` |
| `unknown_flag` | `fl_`, `mode` or `features` with an unknown name | `/mcp/fl_nope` |
| `invalid_value` | A bad dynamic level, format, quality or boolean | `/mcp/fl_dynamic:4`, `/mcp/f_xml`, `/mcp/q_80`, `?readonly=yes` |
| `multiple_actions` | Two selecting items in one component | `/mcp/core,video` |
| `conflicting_modes` | More than one mode requested | `/mcp/fl_dynamic.code` |
| `mode_not_available` | A mode the server or its limit does not allow | `/mcp/fl_code` |

## Recipes

| Goal | Selection |
|---|---|
| A DAM assistant that cannot delete or overwrite | `/mcp/core/-destructive` |
| A reporting agent | `/mcp/all/readonly/f_auto` |
| A video team | `/mcp/core/video` |
| Live streaming only | `/mcp/video:live-streams` |
| Everything except generation | `/mcp/all/-generation` |
| Account setup: presets, metadata fields, triggers | `/mcp/settings/structured-metadata` |
| Everything, small context | `/mcp/all/fl_dynamic` |
| Everything, one tool | `/mcp/all/fl_dynamic:1.inline_schemas` |
| The everyday tools listed, the rest on demand | `/mcp` |
| The everyday tools and nothing else | `/mcp/core` |
| The everyday tools with short definitions | `/mcp/core/q_auto:eco` |
| A module on demand, ready to call after one search | `/mcp/core/video,fl_dynamic/fl_inline_schemas:all/q_auto:eco` |
| Two tools and nothing else | `/mcp/op_upload-asset/op_search-assets` |
| A shared server with no destructive tools | `serve --limit all/x_destructive` |
