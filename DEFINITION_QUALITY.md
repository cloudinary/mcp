# Definition Quality Guide

A client gives the model the definition of every listed tool: its name, its description and its parameters. The `core` preset alone takes about 56,000 tokens, most of it parameter descriptions. The `q_` item of a [selection](TOOL_SELECTION.md) sets how much of that the model gets.

This guide explains how to choose a level, adjust it for single tools, and check the result.

- [In short](#in-short)
- [What each level shows](#what-each-level-shows)
- [Choosing a level](#choosing-a-level)
- [Setting it for part of a selection](#setting-it-for-part-of-a-selection)
- [Which level wins](#which-level-wins)
- [Complete tool descriptions](#complete-tool-descriptions)
- [Single parameters](#single-parameters)
- [Dynamic mode](#dynamic-mode)
- [How a model gets the rest](#how-a-model-gets-the-rest)
- [Measuring the size](#measuring-the-size)
- [Testing with your own tasks](#testing-with-your-own-tasks)
- [Common mistakes](#common-mistakes)
- [Where to set it](#where-to-set-it)

## In short

1. Select fewer tools first. A tool that is not there costs nothing.
2. Put the tools you need only sometimes in [dynamic mode](#dynamic-mode).
3. Shorten what is still listed. Start with `q_auto`, and move to `q_auto:eco` if your client can call [`describe-tool`](#how-a-model-gets-the-rest).
4. Run your own tasks. When one tool fails, raise the level of that tool, not of all of them.

`q_` changes only what the model reads. Every tool accepts the same parameters at every level, and no image or video changes. The names come from [`q_auto` for images](https://cloudinary.com/documentation/image_optimization#automatic_quality_selection_q_auto); `q_max` exists only here.

## What each level shows

| Level | Tool description | Parameters | `core`, about |
|---|---|---|---|
| `q_max`, or no `q_` | Complete | All, complete | 56,000 tokens |
| `q_auto:best` | First paragraph | All, each with the first sentence of its text | 32,000 |
| `q_auto`, the same as `q_auto:good` | First paragraph | All, with a sentence only where the model writes free text | 22,000 |
| `q_auto:eco` | First paragraph, and the names of the parameters left out | Mandatory and common ones, with text as in `good` | 11,000 |
| `q_auto:low` | First paragraph | None | 5,000 |

Token figures are for Claude, rounded, and change as tools are added.

This is `asset-rename` at `eco`. It has 11 parameters: the three mandatory ones are shown, the others are named.

```json
{
  "name": "asset-rename",
  "description": "Updates an existing asset's identifier (public ID) and optionally other metadata in your Cloudinary account. Also: batch_id, context, invalidate, metadata, notification_url, overwrite, to_type, type. Full parameters: describe-tool.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "resource_type": { "type": "string", "enum": ["image", "video", "raw"] },
      "from_public_id": { "type": "string", "description": "The public ID of the asset to rename." },
      "to_public_id": { "type": "string", "description": "The new public ID for the asset." }
    },
    "required": ["resource_type", "from_public_id", "to_public_id"]
  }
}
```

One of the hidden parameters, `overwrite`, at each level:

| Level | The model gets |
|---|---|
| `q_max` | Type, default value, and "Whether to overwrite the target asset if it already exists. Default is false." |
| `q_auto:best` | Type, and "Whether to overwrite the target asset if it already exists." |
| `q_auto` | Type |
| `q_auto:eco` | Its name, in the tool description |
| `q_auto:low` | Nothing |

At every level below `q_max`:

- Types, allowed values and the list of mandatory parameters stay, for the parameters that are shown.
- Length limits, patterns, examples and defaults of `false` are left out. Calls are still checked against the complete definition.
- The `expression` parameter of `search-assets` keeps its complete text down to `eco`, because a model cannot guess the search syntax.
- A parameter name that the tool does not have is refused, and the answer lists the valid names. At `q_max` it is ignored.

At `eco`, the common parameters are the ones most calls of a tool need, for example `public_id`, `tags` and `asset_folder` for `upload-asset`.

## Choosing a level

| Your case | Use |
|---|---|
| A few tools, or cost does not matter | No `q_` |
| Listed tools, any client | `/mcp/core/q_auto` |
| The client lets the model call `describe-tool` and send parameters that are not in the list | `/mcp/core/q_auto:eco` |
| The client, or your own code, drops or refuses parameters that are not in the list | `q_auto` or higher |
| The model picks wrong values, or misreads what a parameter does | `q_auto:best`, for that tool only |
| Tools the model must know about but rarely calls | [Dynamic mode](#dynamic-mode), not `q_auto:low` |

What to expect:

- **`best`** keeps an explanation for every parameter. Use it when the choice between parameters is hard.
- **`good`** relies on the names of parameters and values. `overwrite: boolean` needs no sentence for most models. It never hides a parameter, so it is the safe first step.
- **`eco`** is the shortest list a model can still call from. A task that needs a parameter outside the common ones takes one more call, to `describe-tool`.
- **`low`** makes the model call `describe-tool` before almost every tool. It fits a tool that is rarely used but must stay in the list. For many such tools, dynamic mode is smaller: `/mcp/all/q_auto:low` lists every tool in about 15,000 tokens, and `/mcp/all/fl_dynamic` lists five tools in about 1,500.

We ran ten read-only tasks with Claude Sonnet and Claude Haiku, three times each. All of them were answered correctly at every level down to `eco`. A typical Sonnet session took about 45,000 tokens at `max`, 28,000 at `good` and 22,000 at `eco`. These tasks did not upload, change or delete anything, and other models may behave differently, so [test your own tasks](#testing-with-your-own-tasks).

## Setting it for part of a selection

In a component of its own, `q_` applies to every tool. Next to a preset, module or tool, it applies to that one only.

| Selection | Result |
|---|---|
| `/mcp/q_auto:eco` | The default selection, listed and dynamic tools, at `eco` |
| `/mcp/core/video/q_auto` | Both groups at `good` |
| `/mcp/core,q_auto:eco/video` | `core` at `eco`, `video` in full |
| `/mcp/core/generation,q_auto:eco/q_auto` | `core` at `good`, with every `generation` tool at `eco` |
| `/mcp/core/op_upload-asset,q_max/q_auto:eco` | `core` at `eco`, with `upload-asset` in full |

A good pattern is a low level for everything and a higher one for the tool your work depends on:

```
/mcp/core/op_upload-asset,q_auto:best/q_auto:eco
```

A tool or module that you name this way is also added to the selection when it was not part of it. In the fourth example, `generation` adds the tools that `core` leaves out.

## Which level wins

The most specific level wins:

1. The level of a parameter: `op_search-assets.fields,q_max`
2. The level of a tool: `op_search-assets,q_max`
3. The level of the last preset or module that selects the tool: `assets,q_auto:eco`
4. The level of the whole selection: `q_auto:eco` in a component of its own
5. `q_max`

Details that matter when groups overlap:

- The last preset or module decides even when it has no `q_`: its tools then get the level of the whole selection. `/mcp/core/assets,q_auto:eco` shortens the asset tools of `core`; `/mcp/assets,q_auto:eco/core` is the same as `/mcp/core`.
- `op_<tool>` without a `q_` also gives the tool the level of the whole selection.
- A tool that is both listed and dynamic gets the level of the component that lists it.
- At the same step the last value wins, and a header comes after the URL. The header `cloudinary-quality: max` undoes `/mcp/core/q_auto:eco`, but not `/mcp/core,q_auto:eco`, where the level belongs to `core`.

## Complete tool descriptions

Below `q_max` a tool keeps only the first paragraph of its description. The rest can hold a warning, a required step or syntax. For example, the second paragraph of `delete-metadata-field` says that all data of the field is deleted permanently, and the one of `transform-asset` says to call `get-tx-reference` first.

Add `:description` to keep the complete description and still shorten the parameters:

| Item | `core`, about |
|---|---|
| `q_auto:best:description` | 38,000 tokens |
| `q_auto:description`, the same as `q_auto:good:description` | 28,000 |
| `q_auto:eco:description` | 18,000 |
| `q_auto:low:description` | 12,000 |

Set it only for the tools that need it. In `core`, the description of `search-assets` is much longer than any other, so this costs less than `:description` for everything:

```
/mcp/core/op_transform-asset,q_auto:eco:description/q_auto:eco
```

Use it for a whole group when the group changes or deletes data and no person confirms the calls:

```
/mcp/core/structured-metadata,q_auto:eco:description/q_auto:eco
```

If you need `:description` for every tool, compare with `q_auto` first. `q_auto:eco:description` saves about 4,000 tokens more on `core`, but hides parameters.

## Single parameters

`op_<tool>.<parameter>` sets the level of one parameter:

| Selection | Result |
|---|---|
| `/mcp/core/op_upload-asset.eager,q_max/q_auto:eco` | Shows `eager`, which `eco` hides, with its complete text |
| `/mcp/core/op_upload-asset.notification_url,q_auto/q_auto:eco` | Shows `notification_url` as `good` does |
| `/mcp/core/op_upload-asset.eager,q_auto:low` | Hides `eager`; everything else is in full |

- It needs a `q_`, and it never adds the tool to the selection.
- It takes the name alone, without the object or list the parameter is in, and no `:description`.
- Names can be in any style: `max_results`, `maxResults`.

Use it when the same parameter is missing in many calls. It saves a `describe-tool` call each time for a few hundred tokens or less.

## Dynamic mode

In [dynamic mode](TOOL_SELECTION.md#dynamic-mode) the tools are not in the list, so `q_` changes the size of what the model asks for: the answers of `describe-tool`, and the schemas that `inline_schemas` adds to search results. The list itself stays the same.

| Selection | Result |
|---|---|
| `/mcp/all/fl_dynamic/q_auto` | Every tool on demand, described at `good` |
| `/mcp/core,q_auto/all,fl_dynamic,q_auto:eco` | `core` listed at `good`, the rest on demand at `eco` |
| `/mcp/all/fl_dynamic/fl_inline_schemas/q_auto:eco` | Search results come with short schemas, so most tasks need no `describe-tool` |

`low` would leave nothing to describe, so for dynamic tools it is the same as `eco`.

`inline_schemas` and `eco` work well together: five short schemas cost less than one complete definition of a large tool. Without a `q_`, five complete schemas can take about 20,000 tokens.

## How a model gets the rest

When a listed tool is shortened, `describe-tool` is listed too, and the tool's description points to it. (At `fl_dynamic:1` it is the `cloudinary` tool with the action `describe`.) No setup is needed.

| The model asks for | It gets |
|---|---|
| A tool listed at `low` | The tool at `eco` |
| A tool listed at `eco` | The tool at `good` |
| A tool listed at `good` or `best` | The complete tool |
| A dynamic tool | The tool at its own level |
| Named `parameters` | These parameters, complete |
| Any of these with a `quality` | That level |

Asking for two parameters is much cheaper than asking for the tool:

```json
{ "tools": [{ "name": "upload-asset", "parameters": ["eager", "moderation"] }] }
```

To get the complete definition, whatever the level of the connection:

```json
{ "tools": [{ "name": "upload-asset", "quality": "max" }] }
```

The server's instructions explain this to the model. If your client does not pass server instructions to the model, add one line to your own prompt: "Tool definitions are short. Call `describe-tool` for parameters that are only named."

## Measuring the size

**On the configuration page.** Start `npx @cloudinary/mcp serve` and open `http://localhost:2718/`. "Context cost" shows the size of the list at each level. The bars next to a preset, module or tool set its level, and the details of a tool show what the model does not get as faded text.

**From the command line.** Count the characters of the tool list:

```bash
curl -s http://localhost:2718/mcp/core/q_auto:eco \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | wc -c
```

Divide by about 2.75 for Claude, or 4.4 for GPT models. This is an estimate; the token count of your model provider is exact.

The largest definitions in `core` are `sign-upload`, `upload-asset`, `generate-image-from-images`, `search-assets` and `generate-image`. Together they are more than half of it. Leaving out or shortening these gives most of the saving.

Some clients load tool definitions only when the model needs them. There a level saves less, because most definitions are never loaded.

## Testing with your own tasks

The size of the list is not the cost of a session. A list that is too short leads to extra calls. Compare whole sessions:

1. Write 5 to 10 tasks that your users really give, with an answer you can check. Include one that needs a rare parameter, and one that writes, in an account made for tests.
2. Run each task at least three times on each URL, with the model and client you use:

   ```
   /mcp/core
   /mcp/core/q_auto
   /mcp/core/q_auto:eco
   ```

3. For each URL, record the correct answers, failed calls, `describe-tool` calls and total tokens of the session.
4. Take the cheapest URL that is as correct as `/mcp/core`. Then fix what is left, tool by tool:

| You see | Change |
|---|---|
| `describe-tool` is called for the same parameter again and again | Show it: `op_<tool>.<parameter>,q_auto` |
| `describe-tool` is called for the same tool again and again | Raise it: `op_<tool>,q_auto` |
| Values with a wrong format or meaning | `op_<tool>,q_auto:best` |
| A required step is skipped | `op_<tool>,q_auto:eco:description` |
| The model picks the wrong tool | `:description` for the tools it mixes up, or select fewer tools |
| The model says that a parameter does not exist, and does not call `describe-tool` | `q_auto` for all tools |
| Unknown parameter errors that the model does not recover from | `q_auto` for that tool |

Test again when you change the model. A stronger model needs less text.

## Common mistakes

| Mistake | What happens | Instead |
|---|---|---|
| `/mcp/core,q_auto:eco/video` to shorten everything | `video` stays in full | `/mcp/core/video/q_auto:eco` |
| `/mcp/core,q_auto:eco/assets` to add the rest of `assets` | The asset tools of `core` are in full again | `/mcp/core/assets/q_auto:eco` |
| `/mcp/all/q_auto:low` to offer every tool cheaply | An extra call before almost every tool | `/mcp/all/fl_dynamic` |
| Adding [`fl_output_schemas`](TOOL_SELECTION.md#output-schemas) to a shortened selection | Output schemas are not shortened and are larger than what `q_` saves | Leave it out, unless your client needs `structuredContent` |
| `/mcp/core/q_80` | HTTP 400; only the levels above exist | `/mcp/core/q_auto:eco` |
| Expecting smaller or lower-quality images | `q_` here is about tool definitions | Use `q_auto` in the transformation |

## Where to set it

| Place | Example |
|---|---|
| URL path | `/mcp/core/q_auto:eco` |
| Query parameter, for the whole selection | `/mcp/core?quality=auto:eco` |
| Header, for the whole selection | `cloudinary-quality: auto:eco` |
| stdio | `start --select core/q_auto:eco` |
| One `describe-tool` call | `"quality": "auto:best"` |

A server operator cannot set or limit the level: `--limit` does not take a `q_`.
