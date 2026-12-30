// Auto-generated at build time
export const toolNames: Array<{ name: string; description: string }>= [
  {
    "name": "upload-asset",
    "description": "Uploads media assets (images, videos, raw files) to your Cloudinary product environment\n\nUploads media assets (images, videos, raw files) to your Cloudinary product environment. The file is securely stored\nin the cloud with backup and revision history. Cloudinary automatically analyzes and saves important data about each\nasset, such as format, size, resolution, and prominent colors, which is indexed to enable searching on those attributes.\n\nSupports uploading from:\n- Local file paths (SDKs/MCP server only). For MCP server path MUST start with file://\n- Remote HTTP/HTTPS URLs\n- Base64 Data URIs (max ~60 MB)\n- Private storage buckets (S3 or Google Storage)\n- FTP addresses\n\nThe uploaded asset is immediately available for transformation and delivery upon successful upload.\n\nTransform media files using transformation syntax in delivery URLs, which creates derived files accessible immediately without re-uploading the original.\n"
  },
  {
    "name": "asset-rename",
    "description": "Updates an existing asset's identifier (public ID) and optionally other metadata in your Cloudinary account"
  },
  {
    "name": "generate-archive",
    "description": "Creates an archive (ZIP or TGZ file) that contains a set of assets from your product environment.\n\nCreates a downloadable ZIP or other archive format containing the specified resources."
  },
  {
    "name": "download-asset-backup",
    "description": "Download a backup copy of an asset"
  },
  {
    "name": "delete-asset",
    "description": "Delete asset by asset ID\n\nDeletes an asset using its immutable asset ID.\n"
  },
  {
    "name": "list-images",
    "description": "Get image assets\n\nRetrieves a list of image assets. Results can be filtered by various criteria like tags, prefix, or specific public IDs.\n"
  },
  {
    "name": "list-videos",
    "description": "Get video assets\n\nRetrieves a list of video assets. Results can be filtered by various criteria like tags, prefix, or specific public IDs.\n"
  },
  {
    "name": "list-files",
    "description": "Get raw assets\n\nRetrieves a list of raw assets. Results can be filtered by various criteria like tags, prefix, or specific public IDs.\n"
  },
  {
    "name": "get-asset-details",
    "description": "Get resource by asset ID\n\nReturns the details of a single resource specified by its asset ID."
  },
  {
    "name": "asset-update",
    "description": "Updates an existing asset's metadata, tags, and other attributes using its asset ID\n\nUpdates one or more attributes of a specified resource (asset) by its asset ID. This enables you to update details of an asset by its unique and immutable identifier, regardless of public ID, display name, asset folder, resource type or delivery type. Note that you can also update attributes of an existing asset using the explicit API endpoint.\n"
  },
  {
    "name": "list-tags",
    "description": "Retrieves a list of tags currently applied to assets in your Cloudinary account\n\nRetrieves a comprehensive list of all tags that exist in your product environment for assets of the specified type.\n\n[Cloudinary Admin API documentation](https://cloudinary.com/documentation/admin_api)\n"
  },
  {
    "name": "delete-derived-assets",
    "description": "Delete derived resources\n\nDeletes derived resources by derived resource ID"
  },
  {
    "name": "manage-asset-tags",
    "description": "Adds, removes, or replaces tags on multiple assets\n\nApplies a tag command to the given assets, addressing them by public ID.\n\nThe number of tags multiplied by the number of public IDs must not exceed 10,000.\n"
  },
  {
    "name": "manage-asset-context",
    "description": "Adds or clears contextual metadata on multiple assets\n\nApplies a contextual-metadata command to the given assets, addressing them by public ID.\n"
  },
  {
    "name": "manage-asset-metadata",
    "description": "Sets structured metadata values on multiple assets\n\nAssigns structured metadata field values to the given assets, addressing them by public ID.\n\nValues are merged into each asset's existing structured metadata: fields not mentioned\nkeep their current values, and an empty value clears the field. Every referenced field\nmust already exist in the product environment. Conditional metadata rules are evaluated\nas part of the update.\n"
  },
  {
    "name": "list-transformations",
    "description": "Lists all transformation definitions in your account, including named transformations\n\nRetrieves a list of all transformations, which can be filtered to show either only named or unnamed transformations.\n"
  },
  {
    "name": "get-transformation-details",
    "description": "Retrieves details of a specific transformation\n\nRetrieves details for a named or unnamed transformation.\n"
  },
  {
    "name": "create-transformation",
    "description": "Creates a new named transformation by assigning a custom name to a set of transformation parameters\n\nCreates a new named transformation with the given name and transformation string.\n"
  },
  {
    "name": "update-transformation",
    "description": "Updates the definition of an existing transformation\n\nUpdates a named or unnamed transformation.\n"
  },
  {
    "name": "delete-transformation",
    "description": "Deletes a named transformation from your account\n\nDelete a named or unnamed transformation. Optionally invalidate derived resources generated using the named transformation.\n"
  },
  {
    "name": "create-upload-preset",
    "description": "Creates a new upload preset with specified configuration settings"
  },
  {
    "name": "list-upload-presets",
    "description": "Lists all upload presets configured in the account"
  },
  {
    "name": "get-upload-preset-details",
    "description": "Retrieves details of a single upload preset"
  },
  {
    "name": "update-upload-preset",
    "description": "Updates an existing upload preset's configuration settings"
  },
  {
    "name": "delete-upload-preset",
    "description": "Deletes an upload preset from the account"
  },
  {
    "name": "create-metadata-field",
    "description": "Creates a new structured metadata field in your account\n\nCreates a new metadata field with the specified properties and configuration."
  },
  {
    "name": "list-metadata-fields",
    "description": "Lists all structured metadata fields defined in your Cloudinary product environment\n\nRetrieves a list of all metadata fields in the product environment based on the provided filters."
  },
  {
    "name": "get-metadata-field",
    "description": "Retrieves the definition of a specific structured metadata field by its identifier (external_id)\n\nRetrieves detailed information about the specified metadata field."
  },
  {
    "name": "update-metadata-field",
    "description": "Updates the configuration of an existing metadata field\n\nUpdates the properties and configuration of the specified metadata field."
  },
  {
    "name": "delete-metadata-field",
    "description": "Deletes a structured metadata field definition from your account\n\nPermanently deletes the specified metadata field and all its associated data."
  },
  {
    "name": "update-metadata-datasource-values",
    "description": "Updates the allowed values (the datasource) for a specified metadata field\n\nUpdates the values in a metadata field's datasource, including adding, modifying, or changing the order of values."
  },
  {
    "name": "delete-metadata-datasource-values",
    "description": "Removes one or more allowed values from a metadata field's datasource\n\nRemoves specific values from a metadata field's datasource by their external IDs.\nBy default the values are only marked inactive: they stop being offered, keep counting toward the datasource value limit, and can be restored.\nWith `permanent` set to true the values are deleted for good: they are also removed from the assets that hold them, no longer count toward the limit, cannot be restored, and their external IDs can be used again. Assets themselves are never deleted. The reply then holds only the deleted values, `partial` set to true and the active `count`; an external ID that is already gone is skipped, so a repeated call succeeds.\nA permanent delete is refused, and nothing changes, when one of the values is assigned to more than the allowed number of assets (1000 by default), or when the field is mandatory and removing the values would leave an asset without a value in the field.\n"
  },
  {
    "name": "create-metadata-rule",
    "description": "Creates a new conditional metadata rule\n\nCreates a new metadata rule with the specified properties and configuration."
  },
  {
    "name": "list-metadata-rules",
    "description": "Retrieves a list of all conditional metadata rules defined in your account\n\nRetrieves a list of all metadata rules in the cloud."
  },
  {
    "name": "update-metadata-rule",
    "description": "Updates an existing conditional metadata rule's definition\n\nUpdates the properties and configuration of an existing metadata rule."
  },
  {
    "name": "delete-metadata-rule",
    "description": "Deletes a conditional metadata rule by its ID\n\nPermanently deletes a metadata rule."
  },
  {
    "name": "list-upload-mappings",
    "description": "Retrieves a list of all upload mapping rules configured in your Cloudinary product environment\n\nReturns a list of all upload mappings defined for your account.\nUpload mappings allow you to map an upload preset to a specific folder and URL template.\n"
  },
  {
    "name": "create-upload-mapping",
    "description": "Creates a new upload mapping\n\nCreates a new upload mapping for the specified folder"
  },
  {
    "name": "update-upload-mapping",
    "description": "Updates an existing upload mapping by changing its remote URL template for a given folder\n\nUpdates the URL template for an existing folder mapping"
  },
  {
    "name": "delete-upload-mapping",
    "description": "Deletes a folder upload mapping\n\nPermanently deletes the upload mapping for the specified folder"
  },
  {
    "name": "list-triggers",
    "description": "Lists all webhook notification triggers configured for your product environment\n\nRetrieves a list of all event triggers and notifications within your product environment.\n"
  },
  {
    "name": "create-trigger",
    "description": "Creates a new notification trigger (webhook) by specifying an event type and a destination\n\nCreates a new trigger.\nYour product environment supports triggers up to a maximum determined by multiplying the number of unique event types by the limit of 30 notification URLs.\n"
  },
  {
    "name": "update-trigger",
    "description": "Updates the callback URL of an existing webhook trigger in your Cloudinary account\n\nUpdates a notification URL for a trigger."
  },
  {
    "name": "delete-trigger",
    "description": "Deletes a notification trigger\n\nDeletes a trigger."
  },
  {
    "name": "test-trigger",
    "description": "Tests an existing trigger's filter against sample data\n\nEvaluates an existing trigger's filter against provided sample data.\nUse this endpoint to verify that a trigger's filter will match expected events.\n"
  },
  {
    "name": "get-usage-details",
    "description": "Retrieves comprehensive usage metrics and account statistics\n\nA report on the status of product environment usage, including storage, credits, bandwidth, requests, number of resources, and add-on usage. No date parameter needed to get current usage statistics."
  },
  {
    "name": "create-asset-relations",
    "description": "Add related assets by asset ID\n\nRelates an asset to other assets by their asset IDs, an immutable identifier, regardless of public ID, display name, asset folder, resource type or delivery type. This is a bidirectional process, meaning that the asset will also be added as a related_asset to all the other assets specified. The relation is also a one to many relationship, where the asset is related to all the assets specified, but those assets aren't also related to each other."
  },
  {
    "name": "delete-asset-relations",
    "description": "Delete asset relations by asset ID\n\nUnrelates the asset from other assets, specified by their asset IDs, an immutable identifier, regardless of public ID, display name, asset folder, resource type or delivery type. This is a bidirectional process, meaning that the asset will also be removed as a related_asset from all the other assets specified."
  },
  {
    "name": "create-streaming-profile",
    "description": "Creates a new adaptive streaming profile in your Cloudinary account"
  },
  {
    "name": "list-streaming-profiles",
    "description": "Lists all adaptive streaming profiles (both built-in and custom) defined in your Cloudinary account"
  },
  {
    "name": "get-streaming-profile",
    "description": "Retrieves the details of a single adaptive streaming profile by its name"
  },
  {
    "name": "update-streaming-profile",
    "description": "Modifies an existing adaptive streaming profile's configuration"
  },
  {
    "name": "delete-streaming-profile",
    "description": "Delete custom streaming profile or revert built-in profile to the original settings"
  },
  {
    "name": "move-folder",
    "description": "Renames or moves an entire folder (along with all assets it contains) to a new location\n\nRenames or moves an entire folder (along with all assets it contains) to a new location within your Cloudinary media library."
  },
  {
    "name": "create-folder",
    "description": "Creates a new empty folder in your Cloudinary media library\n\nCreates a new folder at the specified path"
  },
  {
    "name": "delete-folder",
    "description": "Deletes an existing folder from your media library\n\nDeletes a folder and all assets within it."
  },
  {
    "name": "search-folders",
    "description": "Searches for folders whose attributes match a given expression\n\nLists the folders that match the specified search expression. Limited to 2000 results. If no parameters are passed, returns the 50 most recently created folders in descending order of creation time.\n"
  },
  {
    "name": "search-assets",
    "description": "Provides a powerful query interface to filter and retrieve assets and their details\n\nReturns a list of resources matching the specified search criteria.\n\nUses a Lucene-like query language to filter assets by descriptive attributes (`public_id`, `asset_id`, `filename`, `display_name`, `folder` / `asset_folder`, `tags`, `context.<key>`), file details (`resource_type`, `type`, `format`, `bytes`, `width`, `height`, `duration`, `pages`, `aspect_ratio`, `transparent`, `grayscale`), lifecycle dates (`uploaded_at`, `created_at`, `taken_at`, `updated_at`, `last_updated.<kind>`), moderation and lifecycle state (`status`, `moderation_status`, `moderation_kind`), embedded data (`image_metadata.*`), structured metadata (`metadata.<external_id>`), and analysis fields (`face_count`, `colors`, `quality_score`, `illustration_score`, `accessibility_analysis.*`). Supports sorting, aggregate counts, and complex boolean expressions. See the `expression` parameter for the full field reference.\n\n## Expression syntax\n\n- **Match**: `field:value` (token match) or `field=value` (exact match). Examples: `tags:shirt`, `tags=cotton`.\n- **Comparisons**: `>`, `<`, `>=`, `<=` for numbers and dates. Example: `bytes>10000000`.\n- **Ranges**: `field:[from TO to]` inclusive, `field:{from TO to}` exclusive. Example: `width:{200 TO 1028}`.\n- **Booleans**: `AND`, `OR`, `NOT` (uppercase), or `+` (must), `-` (must not). A bare leading `NOT` is a parse error; use `-field:value` to negate the first clause. Wrap every negation in its own parentheses — `a AND (-b) AND (-c) AND d`, or for a group `a AND (NOT (b OR c)) AND d` — because `AND` directly after an unwrapped negation (a bare `-b` / `NOT b` clause or a `NOT (...)` group) is a parse error. Always write `AND` / `OR` explicitly — clauses separated only by a space are OR'ed. Group with parentheses: `(shirt OR pants) AND clothes`.\n- **Wildcards**: trailing `*` only, for prefix match (`filename:logo*`, `public_id:shoes_*`, `format:jp*`, `tags:shirt*`). There is no \"contains\" search: `*logo*` and `*logo` are parse errors on every field. On tokenized fields a trailing `*` matches any token that starts with the term, so `filename:logo*` finds `brand-logo-v2` and `logos_2024`. Not supported on `resource_type` or `type`; on `folder` / `asset_folder` only as `parent/*` (the folder and all its subfolders). Leading `*`, middle `*`, `?`, and bare `*` (`folder:*`, `context.alt:*`) are all parse errors — wildcards cannot be used as a \"field is present\" probe.\n- **Tokenized vs exact fields**: `tags`, `filename`, `display_name`, `context.<key>`, and `metadata.<id>` match on tokens split by whitespace and punctuation — `tags:analysis` matches the tag `full-analysis`. `public_id`, `folder`, `asset_folder`, and `format` match the whole value — `public_id:dog` will not match `dog_pldcwy`; use `public_id=\"dog_pldcwy\"` (exact) or `public_id:dog*` (prefix). These exact-match fields still accept a trailing `*` for prefix match (on `folder` / `asset_folder` only as `parent/*`; a partial folder name such as `asset_folder:prod*` matches nothing).\n- **Dates**: ISO-8601 in quotes (`uploaded_at>\"2024-01-15\"`, `created_at>\"2026-01-01T00:00:00Z\"`) or relative shorthand `Nh`, `Nd`, `Nw` (`uploaded_at>1d`, `created_at:[4w TO 1w]`). Send raw `<`/`>`, never HTML-escaped.\n- **Quoting**: wrap any value containing a space, colon, or other reserved character (`! ( ) { } [ ] ^ ~ ?  \\ = & < > |`) in double quotes, or escape each character with `\\`. Examples: `tags:\"service:mantels\"`, `tags:\"brand:openhaul\"`, `aspect_ratio:\"16:9\"`, `folder:\"My Folder\"`.\n\n## Common mistakes\n\n- No leading wildcard and no \"contains\" search. `public_id:*logo*`, `filename:*logo*`, `display_name:*logo`, and a bare `*logo*` are all parse errors. To find assets by a word in their name use `filename:logo* OR display_name:logo*`, or a bare `logo` to search all text fields.\n- No months or years shorthand. `1m` and `1y` are not supported; use ISO dates: `created_at>\"2024-01-01\"` or `created_at:[\"2024-01-01\" TO \"2024-04-01\"]`.\n- Use `folder:` or `asset_folder:` (singular); `folders:`, `asset_folder_id:`, and other invented variants are not valid fields. Pass the exact folder path, or `parent/*` to include subfolders.\n- There is no \"has any value\" / presence probe. `folder:*`, `metadata.alt:*`, `context.key:*`, `tags:*`, and `-tags:*` are all parse errors. See *\"Which assets have any value for `metadata.<id>`?\"* under **Common tasks** for workarounds.\n- `AND` directly after a negated clause is a parse error: `a AND NOT b AND NOT c`, `a AND -b AND -c`, `-foo AND bar`, and `NOT foo AND bar` all fail. Wrap every negation in its own parentheses instead — `a AND (-b) AND (-c)`, `(-foo) AND bar` — or negate a group: `a AND (NOT (b OR c))`. The same applies to groups: `a AND NOT (b OR c) AND d` fails, `a AND (NOT (b OR c)) AND d` works. Only the last clause of an expression may be an unwrapped negation (`a AND -b`, `a AND NOT (b OR c)`).\n- Do not separate clauses with a space only. `a -b -c` and `a NOT b NOT c` parse, but a space means OR, so they return far more than intended. `-(b OR c)` also parses but does not exclude `b` and `c`; use `(NOT (b OR c))`.\n- A negated value group (`-tags:(b OR c)`, `-tags=(b OR c)`) is a parse error; negate whole clauses instead: `NOT (tags:b OR tags:c)`.\n- `public_id:dog` will not match `dog_pldcwy`. Use `public_id=\"dog_pldcwy\"` (exact) or `public_id:dog*` (prefix).\n- `tags=service:mantels` fails because the unquoted colon is parsed as a field separator. Use `tags=\"service:mantels\"` or `tags=service\\:mantels`.\n- Do not HTML-escape operators. Send `uploaded_at<1h`, not `uploaded_at&lt;1h`.\n- Do not leave an operand empty (e.g. `tags: AND -tags:foo`). Omit the empty clause entirely.\n\n## Tips\n\n- Set `max_results: 0` to return only `total_count` and `aggregations` without any resource payload — useful for counts and aggregation-only queries.\n- `total_count` is always present in the response; prefer it over running an aggregation just to get a count.\n- `aggregate` (both simple and range variants) and the `metadata`, `image_metadata`, `image_analysis` values of `with_field` require a Tier 2 search plan.\n- Range aggregations require each range to include a `key` label (1–20 chars, `[a-zA-Z0-9_-]+`) and at least one of `from` / `to`.\n\n## Common tasks\n\n- **Find assets by name or keyword** — `filename:logo* OR display_name:logo*` matches any asset whose name has a word starting with `logo` (case-insensitive; words are split on spaces, hyphens, and underscores). A bare `logo` searches all text fields, including tags and public ID. Do not wrap the term in `*`. `public_id` matches only the full path (`public_id=\"folder/logo_x1\"`) or a full-path prefix (`public_id:folder/logo*`, case-sensitive), so prefer `filename` for name searches.\n- **Count matching assets** — put the filter in `expression` with `max_results: 0` and read `total_count` from the response. Works on every tier; no `aggregate` needed.\n- **Preview one matching asset** — set `max_results: 1`; add `with_field: [\"tags\", \"context\"]` (or `metadata`, Tier 2) to inspect values. Prefer this over fetching and scanning a full page.\n- **Distribution of values for a field** — Tier 2: `aggregate: [format|resource_type|type]` for enum counts, or range aggregations on `bytes`, `image_pixels`, `video_pixels`, or `duration`. Tier 1 fallback: run N small queries with `max_results: 0`, one per candidate value, and read `total_count` from each.\n- **\"Which assets have any value for `metadata.<id>`?\"** — not expressible directly (`metadata.X:*` is a parse error; there is no presence probe). Workarounds: (a) if the field has a known value set, enumerate — `metadata.region:(apac OR emea OR amer)`; (b) query broadly with `with_field: [\"metadata\"]` (Tier 2) and filter client-side for entries where the field is set; (c) at ingest time, attach a sentinel tag whenever the field is set, then search by that tag.\n- **Newest / largest N** — keep the filter in `expression` and sort explicitly: `sort_by: [{uploaded_at: \"desc\"}]` with `max_results: 10`.\n- **Filter by folder** — both `asset_folder:\"parent/child\"` and `folder:\"parent/child\"` match an exact folder path, and `asset_folder:parent/*` matches the folder and all its subfolders; there is no \"contains\" and no partial folder name. To query across multiple folders, enumerate: `asset_folder:(\"campaigns/2024\" OR \"campaigns/2025\")`.\n- **Filter by metadata when you only know the label** — first call `list-metadata-fields` to resolve the label to an `external_id`, then query `metadata.<external_id>:value`.\n- **Multiple independent filters in one turn** — prefer one `expression` with `OR` / parentheses over firing many parallel calls: `metadata.region:apac OR metadata.region:emea` in a single request is faster and more reliable than two parallel requests.\n\n## Examples\n\n- `resource_type:image AND (filename:logo* OR display_name:logo*)`\n- `tags:shirt AND uploaded_at>1d`\n- `resource_type:image AND bytes>1000000 AND (format:png OR format:jpg)`\n- `folder:products AND context.category:electronics`\n- `tags:\"service:mantels\" AND (-tags:discontinued) AND uploaded_at>\"2026-01-01T00:00:00Z\"`\n"
  },
  {
    "name": "visual-search-assets",
    "description": "Finds images in your asset library based on visual similarity or content\n\nReturns a list of resources that are visually similar to a specified image. You can provide the source image for comparison in one of three ways:\n- Provide a URL of an image\n- Specify the asset ID of an existing image\n- Provide a textual description\n"
  },
  {
    "name": "generate-image",
    "description": "Generate an image from a text prompt\n\nCreate any image from a text description with AI: photos, illustrations,\nlogos, icons, product shots, banners, ads, social posts, concept art,\nmockups, and images with readable text. Several image models are\navailable. Leave out `model` and a default is used.\n\n**Storage is optional.** Get the image at a temporary link without\nsaving anything to your account, or keep it in your Media Library, ready\nto deliver, transform and optimize.\n\n**What you get back.** Each image comes with its URL, size, format and\nthe model that made it, either in the response or, for longer jobs, from\na background task you can check or be notified about. Each generation\nuses Image Generation credits.\n\nTo edit, restyle or combine existing images, use image-to-image\n(`generate-image-from-images`) instead.\n"
  },
  {
    "name": "generate-image-from-images",
    "description": "Edit or combine images with a text prompt\n\nEdit, restyle or combine existing images with AI, guided by a text\nprompt: replace a background, add or remove objects, apply a style, make\non-brand variants, keep a character or product consistent across scenes,\nvirtual try-on, or extend an image. Pass up to 4 reference images, each\na public HTTPS `url` or an `asset_id` from the user's Cloudinary\naccount, and refer to them in the prompt as `[1]`, `[2]`, …. For a local\nfile, upload it first and reference it by its `asset_id`. Leave out\n`model` and a strong default edit model is used; only edit-capable\nmodels are accepted.\n\n**Storage is optional.** Get the image at a temporary link without\nsaving anything to your account, or keep it in your Media Library.\n\n**What you get back.** Each image comes with its URL, size, format and\nthe model that made it, either in the response or, for longer jobs, from\na background task you can check or be notified about. Each generation\nuses Image Generation credits.\n"
  },
  {
    "name": "get-generation-task",
    "description": "Check the status and result of a generation task\n\nCheck on an image generation running in the background: whether it is\npending, processing, completed or failed, and, once it has completed,\nthe generated images with their URLs, size and format.\n"
  },
  {
    "name": "tasks-get-status",
    "description": "Get analysis task status\n\nGet the status of an analysis task."
  },
  {
    "name": "list-canvas-applets",
    "description": "List applets\n\nReturns the account's saved Video Canvas applets as summaries, without their inputs, blocks, connections, or outputs."
  },
  {
    "name": "create-canvas-applet",
    "description": "Create an applet\n\nCreates an applet from its content (inputs, blocks, connections, and outputs). Cloudinary compiles the action blocks to validate them and returns the stored applet. For a derived applet, the compiled blocks are also saved as a named transformation."
  },
  {
    "name": "get-canvas-applet",
    "description": "Get an applet\n\nReturns a single applet with its full content, including its inputs, blocks, connections, and outputs."
  },
  {
    "name": "replace-canvas-applet",
    "description": "Replace an applet's content\n\nReplaces the full content of an existing applet and recompiles its action blocks to validate them. For a derived applet, its backing named transformation is also updated."
  },
  {
    "name": "delete-canvas-applet",
    "description": "Delete an applet\n\nDeletes an applet and its stored content. For a derived applet, the named transformation that backs it isn't deleted, so delivery URLs and SDK calls that reference it keep working. To stop delivering the transformation, delete the named transformation separately."
  },
  {
    "name": "list-live-streams",
    "description": "Get a list of live streams"
  },
  {
    "name": "create-live-stream",
    "description": "Create a new live stream"
  },
  {
    "name": "get-live-stream",
    "description": "Get a single live stream"
  },
  {
    "name": "update-live-stream",
    "description": "Update a live stream"
  },
  {
    "name": "delete-live-stream",
    "description": "Delete a live stream"
  },
  {
    "name": "activate-live-stream",
    "description": "Manually activate a live stream"
  },
  {
    "name": "idle-live-stream",
    "description": "Manually idle a live stream"
  },
  {
    "name": "list-live-stream-outputs",
    "description": "Get a list of live stream outputs"
  },
  {
    "name": "create-live-stream-output",
    "description": "Create a new live stream output"
  },
  {
    "name": "get-live-stream-output",
    "description": "Get a single live stream output"
  },
  {
    "name": "update-live-stream-output",
    "description": "Update a live stream output"
  },
  {
    "name": "delete-live-stream-output",
    "description": "Delete a live stream output"
  },
  {
    "name": "get-live-stream-stats",
    "description": "Get live stream input stats\n\nReturns the input stats collected for a live stream during a time range, such as the incoming video and audio bitrates, the resolution and codecs declared by the streaming software, and the number of dropped frames. Stats are kept for 30 days. Returns an empty list when no stats were collected in the time range, for example when the stream wasn't receiving input."
  },
  {
    "name": "get-live-stream-health",
    "description": "Get live stream health\n\nAssesses the health of a live stream's input from the stats collected during a time range. The assessment compares the incoming video and audio bitrates to the bitrates expected for the stream's resolution, frame rate, and codecs, and also takes into account the ratio of incoming to outgoing bitrate and the number of dropped frames. By default, it covers the last 15 seconds, so you can poll it to monitor a stream while it runs."
  },
  {
    "name": "get-live-stream-viewer-metrics",
    "description": "Get live stream viewer metrics\n\nReturns viewer metrics for the latest session of a live stream: how many people are watching now, how many watched in total, and the average watch time. A session runs from when the stream is activated until it goes idle.\n\nViewer data is reported by the Cloudinary Video Player, which sends an event when a viewer starts and stops watching the stream, unless the player's `cloudinaryAnalytics` option is set to `false`. Viewers who watch the stream in other players aren't counted.\n"
  },
  {
    "name": "get-live-stream-viewer-time-series",
    "description": "Get live stream viewer metrics over time\n\nReturns one viewer metric for the latest session of a live stream as a time series, with a data point every five seconds from `from` to `to`. Use it to chart how the audience changed during the session. Viewer data comes from the Cloudinary Video Player, as described for the viewer metrics endpoint."
  },
  {
    "name": "generate-video-from-image",
    "description": "Create a video generation job\n\nSubmits an image and prompt for video generation and returns a job you can poll for the result."
  },
  {
    "name": "get-video-generation-job",
    "description": "Poll a video generation job\n\nReturns the current status of a generation job. When the status is `completed`, the response includes the generated video's asset details and delivery URL."
  },
  {
    "name": "list-image-to-video-prompts",
    "description": "Get a list of image to video prompts\n\nReturns all saved image-to-video prompts for your product environment."
  },
  {
    "name": "create-image-to-video-prompt",
    "description": "Create an image to video prompt\n\nSaves a reusable prompt with a display name so you can apply it to future generations."
  },
  {
    "name": "get-image-to-video-prompt",
    "description": "Get an image to video prompt\n\nReturns a single saved prompt by its ID."
  },
  {
    "name": "update-image-to-video-prompt",
    "description": "Update an image to video prompt\n\nUpdates the display name and/or prompt text of a saved prompt."
  },
  {
    "name": "delete-image-to-video-prompt",
    "description": "Delete an image to video prompt\n\nPermanently deletes a saved prompt by its ID."
  },
  {
    "name": "analyze-video",
    "description": "Create an AI Video Analysis job\n\nSubmits a stored video asset for visual analysis and returns a job you can poll for the result."
  },
  {
    "name": "get-video-analysis-job",
    "description": "Poll an AI Video Analysis job\n\nReturns the current status of an analysis job. When the status is `completed`, the response includes the generated visual transcript file's asset details and delivery URL."
  },
  {
    "name": "list-video-elements",
    "description": "List a video's elements\n\nReturns the elements of the given type that are attached to a video, such as its custom poster or its transcript files. Each element is a separate asset related to the video. Results are paginated; when `next_cursor` is returned, pass it as `cursor` to get the next page."
  },
  {
    "name": "upload-video-element",
    "description": "Upload a video element\n\nUploads a file as a video element and attaches it to the video whose asset ID you pass as `videoAssetId` in the path. The element is stored as its own asset, in the same asset folder as the video, with a public ID based on the video's public ID.\n\nHow to send the file depends on the element type:\n- `poster`: send the image as `file` in a `multipart/form-data` request, or send `{\"url\": \"<image URL>\"}` as `application/json` to upload it from a URL. The poster's public ID is `<video public ID>_poster`.\n- `transcript`: send a `.srt`, `.vtt`, or `.transcript` file as `file` in a `multipart/form-data` request. Cloudinary converts it to its `.transcript` format. To upload a translation, also send `language_code`. The public ID is `<video public ID>.<language_code>.transcript`, or `<video public ID>.transcript` without a language code.\n- `visual_transcript`: send a `.srt`, `.vtt`, or `.transcript` file as `file` in a `multipart/form-data` request. Cloudinary converts it to its `.transcript` format. The public ID is `<video public ID>.visual.transcript`.\n\nFiles can be up to 30 MB. Chapters can't be uploaded.\n"
  },
  {
    "name": "delete-video-elements",
    "description": "Delete video elements\n\nDeletes elements of the given type from a video. By default, deletes all of the video's elements of that type, for example every transcript including translations. To delete a single element, pass its `assetId`. The element assets are deleted, not just detached from the video. The response confirms the request but doesn't list the deleted elements, so to check what's left, list the video's elements."
  },
  {
    "name": "list-collections",
    "description": "List collections\n\nReturns the collections the caller may read, most-recently-updated first by default (`updated_at desc`). Results are paginated: pass the returned `next_cursor` back to fetch the next page.\n"
  },
  {
    "name": "create-collection",
    "description": "Create a collection\n\nCreates a collection under the given product environment and makes the caller the owner."
  },
  {
    "name": "get-collection",
    "description": "Get a collection\n\nReturns a single collection by its external ID."
  },
  {
    "name": "update-collection",
    "description": "Update a collection\n\nUpdates a collection's name, description, and (for dynamic collections) configuration. Only the fields you include in the request are changed. The caller must be allowed to update the collection. A collection's type (manual/dynamic) is fixed at creation and can't be changed.\n"
  },
  {
    "name": "delete-collection",
    "description": "Delete a collection\n\nDeletes a collection. The caller must be allowed to update the collection; the underlying assets are not modified or deleted.\n"
  },
  {
    "name": "list-collection-assets",
    "description": "List a collection's assets\n\nReturns the assets in a collection, newest first by default. For a `manual` collection, these are the assets that have been added to it; for a `dynamic` collection, they're the assets currently matching its filter expression. Only assets the caller has permission to view are included. Results are paginated: pass the returned `next_cursor` back to fetch the next page.\n"
  },
  {
    "name": "add-collection-assets",
    "description": "Add assets to a collection\n\nAdds assets to an existing collection. The caller must be allowed to update the collection and view the assets.\n"
  },
  {
    "name": "remove-collection-assets",
    "description": "Remove assets from a collection\n\nRemoves the specified assets from an existing collection. The caller must be allowed to update the collection. Assets that are not in the collection are ignored, and the underlying assets are not modified or deleted.\n"
  },
  {
    "name": "publish-collection",
    "description": "Publish a collection\n\nCreates a shareable public page for the collection and returns its URL."
  },
  {
    "name": "list-collection-public-pages",
    "description": "List a collection's public pages\n\nReturns the public pages (shareable links) that have been created for the collection."
  },
  {
    "name": "get-collection-public-page",
    "description": "Get a public page\n\nReturns a single public page of a collection by its external ID."
  },
  {
    "name": "update-collection-public-page",
    "description": "Update a public page\n\nUpdates the settings of a collection's public page and returns the updated page. Protecting a page (`protection_mode: email_otp`) requires the secured-sharing feature on your plan; otherwise the request fails with 403. Invalid protection settings fail with 400 and error code `invalid_protection_settings`, listing every problem found.\n"
  },
  {
    "name": "unpublish-collection-public-page",
    "description": "Unpublish a collection's public page\n\nDeletes a collection's public page so it's no longer shareable. The collection and its assets aren't changed or deleted.\n"
  },
  {
    "name": "analyze-ai-vision-general",
    "description": "Analyze - AI Vision General\n\nThe General mode serves a wide array of applications by providing detailed answers to diverse questions about an image. Users can inquire about any aspect of an image, such as identifying objects, understanding scenes, or interpreting text within the image."
  },
  {
    "name": "analyze-ai-vision-moderation",
    "description": "Analyze - AI Vision Moderation\n\nThe Moderation mode accepts multiple questions about an image, to which the response provides concise answers of \"yes,\" \"no,\" or \"unknown.\" This functionality allows for a nuanced evaluation of whether the image adheres to specific content policies, creative specs, or aesthetic criteria."
  },
  {
    "name": "analyze-ai-vision-tagging",
    "description": "Analyze - AI Vision Tagging\n\nThe Tagging mode accepts a list of tag names along with their corresponding descriptions. If the image matches the description, which may encompass various elements, it will be appropriately tagged. This approach enables customers to align with their own brand taxonomy, offering a dynamic, flexible, and open method for image classification."
  },
  {
    "name": "analyze-captioning",
    "description": "Analyze - Captioning\n\nProvides a caption for an image."
  },
  {
    "name": "analyze-cld-fashion",
    "description": "Analyze - Cld-Fashion\n\nAnalyze an image using the [Cld-Fashion](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. Cloudinary's fashion model is specifically dedicated to items of clothing. The response includes attributes of the clothing identified, for example whether the garment contains pockets, its material and the fastenings used."
  },
  {
    "name": "analyze-cld-text",
    "description": "Analyze - Cld-Text\n\nAnalyze an image using the [Cld-Text](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. Cloudinary's text model tells you if your image includes text, and where it's located. Used with image tagging, you can then search for images that contain blocks of text. Used with object-aware cropping, you can choose to keep only the text part, or specify a crop that avoids the text."
  },
  {
    "name": "analyze-coco",
    "description": "Analyze - Coco\n\nAnalyze an image using the [Coco](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. The [Common Objects in Context](https://cocodataset.org/) model contains just 80 common objects."
  },
  {
    "name": "analyze-google-logo-detection",
    "description": "Analyze - Google Logo Detection\n\nDetects popular product logos within an image."
  },
  {
    "name": "analyze-google-tagging",
    "description": "Analyze - Google Tagging\n\nProvides tags for an image using Google's tagging service."
  },
  {
    "name": "analyze-human-anatomy",
    "description": "Analyze - Human Anatomy\n\nAnalyze an image using the [Human Anatomy](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. Cloudinary's human anatomy model identifies parts of the human body in an image. It works best when the majority of a human body is detected in the image."
  },
  {
    "name": "analyze-image-quality",
    "description": "Analyze - Image Quality Analysis\n\nAnalyze an image using the [Image Quality Analysis](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#image_quality_analysis) model."
  },
  {
    "name": "analyze-lvis",
    "description": "Analyze - Lvis\n\nAnalyze an image using the [Lvis](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. The [Large Vocabulary Instance Segmentation](https://www.lvisdataset.org/) model contains thousands of general objects."
  },
  {
    "name": "analyze-shop-classifier",
    "description": "Analyze - Shop Classifier\n\nAnalyze an image using the [Shop Classifier](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. Cloudinary's shop classifier model detects if the image is a product image taken in a studio, or if it's a natural image."
  },
  {
    "name": "analyze-unidet",
    "description": "Analyze - Unidet\n\nAnalyze an image using the [Unidet](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#ai_based_image_captioning) content-aware detection model. The [UniDet](https://github.com/xingyizhou/UniDet) model is a unified model, combining a number of object models, including [Objects365](https://www.objects365.org/overview.html), which focuses on diverse objects in the wild."
  },
  {
    "name": "analyze-watermark-detection",
    "description": "Analyze - Watermark Detection\n\nAnalyze an image using the [Watermark Detection](https://cloudinary.com/documentation/cloudinary_ai_content_analysis_addon#watermark_detection) detection model."
  },
  {
    "name": "get-tx-reference",
    "description": "Get Cloudinary transformation rules documentation from official docs\n\n🚨 WHEN TO USE:\n- MANDATORY before creating, modifying, or discussing Cloudinary transformations\n- REQUIRED when user asks for image/video effects, resizing, cropping, filters, etc.\n- NOT needed for simple asset management (upload, list, delete, etc.)\n- ⚠️ CALL ONLY ONCE per session - documentation doesn't change, reuse the knowledge. Call again only when you need SDK code, with language\n\n🚨 STRICT REQUIREMENTS (when transformations are involved):\n- MUST call this tool BEFORE any transformation-related task (but only once)\n- MUST read and understand the returned documentation\n- DO NOT attempt transformations without consulting this reference\n- DO NOT make up transformation parameters\n- DO NOT guess syntax - only use documented parameters\n- DO NOT call this tool multiple times for the same language - the docs are static, remember them\n\nThis tool returns the complete, authoritative Cloudinary transformation reference that contains all valid parameters, syntax rules, and best practices. SDK code examples are left out unless you pass language."
  },
  {
    "name": "transform-asset",
    "description": "Generate derived transformations for existing assets using Cloudinary's explicit API with eager transformations\n\n⚠️ CRITICAL PREREQUISITES:\n1. MUST call get-tx-reference tool first\n2. MUST validate transformation syntax against official docs\n3. MUST use only documented parameters from the reference\n4. MUST follow proper URL component structure (slashes between components, commas within)\n\n📋 VALIDATION CHECKLIST:\n- ✅ Called get-tx-reference tool\n- ✅ Verified all parameters exist in official docs\n- ✅ Used correct syntax (e.g., f_auto/q_auto not f_auto,q_auto)\n- ✅ Applied proper component chaining rules\n- ✅ Included crop mode when using width/height\n\nThis tool creates actual derived assets on Cloudinary using the explicit API."
  },
  {
    "name": "sign-upload",
    "description": "Use this tool when the user wants to upload a file to Cloudinary directly from their own machine or environment. It signs Upload API parameters so the caller can POST files straight to the Cloudinary Upload API, without the API secret.\n\nNOT suitable for large files (>100 MB) or bulk uploads: use the Cloudinary CLI (`cld uploader upload`) or an SDK instead.\n\nReturns one credential object per input entry:\n  upload_params: form fields to send verbatim (includes timestamp)\n  api_key: Cloudinary API key\n  signature: signature over upload_params; invalid if any field changes\n  host: Upload API hostname\n  cloud_name: Cloudinary cloud name\n\nSend only signable params (public_id, folder, tags, context, metadata, eager, transformation, ...). file, resource_type, api_key, signature and timestamp are ignored.\n\nTo upload, POST multipart/form-data to https://<host>/v1_1/<cloud_name>/<resource_type>/upload with the file, api_key, signature and EVERY key from upload_params as its own form field. resource_type (image/video/raw/auto) is part of the URL. The signature is valid for one hour.\n\nExample:\n  curl https://<host>/v1_1/<cloud_name>/image/upload \\\n    -F 'file=@\"/path/to/photo.jpg\"' \\\n    -F 'api_key=<api_key>' -F 'signature=<signature>' \\\n    -F 'timestamp=<upload_params.timestamp>' \\\n    -F 'public_id=<upload_params.public_id>'   # one -F per upload_params key\n\nQuote the path as shown: single quotes around the -F value, double quotes around the path."
  },
  {
    "name": "upload-from-device",
    "description": "Opens a file picker in the chat so the user can upload files from their own device, such as a computer or a phone, to Cloudinary.\n\nUse it whenever the user asks to upload a file that is on their computer, phone or other device: a local file, a path on their machine, a file on their desktop, or a chat attachment you cannot reach. It uploads nothing itself and returns at once. The user picks or drops one or several files in the view, and the view sends them straight to Cloudinary (up to 100 MB each).\n\nAfter calling it, tell the user in one short sentence to choose the files in the view. Do not say that anything was uploaded.\n\nFor a file that is already at a URL, use upload-asset."
  },
  {
    "name": "configure-mcp",
    "description": "Show which Cloudinary tools this MCP connection serves, and open an app where the user picks tools and copies a new server URL or client configuration.\n\nUse when the user asks which tools are available, wants more or fewer tools, or asks how to change this server's configuration.\n\nReturns the server URL, the tools in the tool list, and the tools found through search. The tools cannot be changed from the chat: the user replaces the URL or configuration in the client and reconnects."
  }
];
