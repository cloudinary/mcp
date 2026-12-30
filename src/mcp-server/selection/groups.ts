/*
 * Tool grouping data: modules, sub-modules and presets.
 */

// Module -> sub-module -> tool names. A tool is in one sub-module.
export const MODULES: Record<string, Record<string, string[]>> = {
  assets: {
    upload: ["upload-asset", "upload-from-device", "sign-upload"],
    manage: [
      "asset-rename",
      "asset-update",
      "delete-asset",
      "get-asset-details",
      "list-files",
      "list-images",
      "list-videos",
    ],
    metadata: [
      "manage-asset-context",
      "manage-asset-metadata",
      "manage-asset-tags",
      "list-tags",
    ],
    relations: ["create-asset-relations", "delete-asset-relations"],
    folders: ["create-folder", "delete-folder", "move-folder", "search-folders"],
    search: ["search-assets", "visual-search-assets"],
    export: ["download-asset-backup", "generate-archive"],
  },
  collections: {
    manage: [
      "create-collection",
      "delete-collection",
      "get-collection",
      "list-collections",
      "update-collection",
    ],
    assets: [
      "add-collection-assets",
      "list-collection-assets",
      "remove-collection-assets",
    ],
    "public-pages": [
      "get-collection-public-page",
      "list-collection-public-pages",
      "publish-collection",
      "unpublish-collection-public-page",
      "update-collection-public-page",
    ],
  },
  "structured-metadata": {
    fields: [
      "create-metadata-field",
      "delete-metadata-datasource-values",
      "delete-metadata-field",
      "get-metadata-field",
      "list-metadata-fields",
      "update-metadata-datasource-values",
      "update-metadata-field",
    ],
    rules: [
      "create-metadata-rule",
      "delete-metadata-rule",
      "list-metadata-rules",
      "update-metadata-rule",
    ],
  },
  transformations: {
    delivery: ["transform-asset", "get-tx-reference", "delete-derived-assets"],
    named: [
      "create-transformation",
      "delete-transformation",
      "get-transformation-details",
      "list-transformations",
      "update-transformation",
    ],
  },
  generation: {
    image: ["generate-image", "generate-image-from-images", "get-generation-task"],
    video: ["generate-video-from-image", "get-video-generation-job"],
    "video-prompts": [
      "create-image-to-video-prompt",
      "delete-image-to-video-prompt",
      "get-image-to-video-prompt",
      "list-image-to-video-prompts",
      "update-image-to-video-prompt",
    ],
  },
  analysis: {
    image: [
      "analyze-ai-vision-general",
      "analyze-ai-vision-moderation",
      "analyze-ai-vision-tagging",
      "analyze-captioning",
      "analyze-cld-fashion",
      "analyze-cld-text",
      "analyze-coco",
      "analyze-google-logo-detection",
      "analyze-google-tagging",
      "analyze-human-anatomy",
      "analyze-image-quality",
      "analyze-lvis",
      "analyze-shop-classifier",
      "analyze-unidet",
      "analyze-watermark-detection",
      "tasks-get-status",
    ],
    video: ["analyze-video", "get-video-analysis-job"],
  },
  video: {
    "live-streams": [
      "activate-live-stream",
      "create-live-stream",
      "create-live-stream-output",
      "delete-live-stream",
      "delete-live-stream-output",
      "get-live-stream",
      "get-live-stream-health",
      "get-live-stream-output",
      "get-live-stream-stats",
      "get-live-stream-viewer-metrics",
      "get-live-stream-viewer-time-series",
      "idle-live-stream",
      "list-live-stream-outputs",
      "list-live-streams",
      "update-live-stream",
      "update-live-stream-output",
    ],
    canvas: [
      "create-canvas-applet",
      "delete-canvas-applet",
      "get-canvas-applet",
      "list-canvas-applets",
      "replace-canvas-applet",
    ],
    elements: [
      "delete-video-elements",
      "list-video-elements",
      "upload-video-element",
    ],
    "streaming-profiles": [
      "create-streaming-profile",
      "delete-streaming-profile",
      "get-streaming-profile",
      "list-streaming-profiles",
      "update-streaming-profile",
    ],
  },
  settings: {
    "upload-presets": [
      "create-upload-preset",
      "delete-upload-preset",
      "get-upload-preset-details",
      "list-upload-presets",
      "update-upload-preset",
    ],
    "upload-mappings": [
      "create-upload-mapping",
      "delete-upload-mapping",
      "list-upload-mappings",
      "update-upload-mapping",
    ],
    triggers: [
      "create-trigger",
      "delete-trigger",
      "list-triggers",
      "test-trigger",
      "update-trigger",
    ],
    usage: ["get-usage-details"],
    mcp: ["configure-mcp"],
  },
};

// Tools that make no Cloudinary API call and need no credentials.
export const PUBLIC_TOOLS: string[] = ["get-tx-reference"];

// The most used tools, and the ones their results need.
export const ESSENTIAL_TOOLS: string[] = [
  "upload-asset",
  "upload-from-device",
  "sign-upload",
  "asset-rename",
  "asset-update",
  "delete-asset",
  "get-asset-details",
  "get-tx-reference",
  "list-images",
  "list-videos",
  "transform-asset",
  "manage-asset-tags",
  "create-folder",
  "search-folders",
  "search-assets",
  "visual-search-assets",
  "get-usage-details",
  "generate-image",
  "generate-image-from-images",
  "get-generation-task",
  "generate-video-from-image",
  "get-video-generation-job",
];

// Preset -> tool names, or a selection in the path syntax. The "all" preset is implicit.
export const PRESETS: Record<string, string[] | string> = {
  core: [
    "upload-asset",
    "upload-from-device",
    "sign-upload",
    "asset-rename",
    "asset-update",
    "delete-asset",
    "delete-derived-assets",
    "download-asset-backup",
    "generate-archive",
    "get-asset-details",
    "get-tx-reference",
    "list-files",
    "list-images",
    "list-tags",
    "list-videos",
    "transform-asset",
    "manage-asset-context",
    "manage-asset-metadata",
    "manage-asset-tags",
    "create-asset-relations",
    "delete-asset-relations",
    "create-folder",
    "delete-folder",
    "move-folder",
    "search-folders",
    "search-assets",
    "visual-search-assets",
    "get-usage-details",
    "add-collection-assets",
    "create-collection",
    "delete-collection",
    "get-collection",
    "list-collection-assets",
    "list-collections",
    "publish-collection",
    "remove-collection-assets",
    "update-collection",
    "generate-image",
    "generate-image-from-images",
    "get-generation-task",
    "generate-video-from-image",
    "get-video-generation-job",
  ],
  // The core tools listed, every other tool through the dynamic tools.
  default: "t_core/t_all,fl_dynamic",
  // The most used tools listed, every other tool through the dynamic tools.
  essentials: `${ESSENTIAL_TOOLS.map((name) => `op_${name}`).join("/")}/t_all,fl_dynamic`,
  // The connectors listed in the Claude and ChatGPT directories.
  claude: "t_default,x_generation",
  chatgpt: "t_core",
  // The tools of each server that preceded this one; a new sub-module joins the preset that has the rest of its module.
  // upload-from-device is left out of asset-management: that server's released tools do not have it.
  "asset-management":
    "m_assets,-op_upload-from-device/m_collections/m_transformations,x_transformations:named/m_generation:image/m_generation:video/m_settings:usage",
  "environment-config":
    "m_settings,x_settings:usage,x_settings:mcp/m_transformations:named/m_video:streaming-profiles",
  "structured-metadata": "m_structured-metadata",
  analysis: "m_analysis,x_analysis:video",
  "media-generation": "m_generation,x_generation:video,x_generation:video-prompts",
  video:
    "m_video,x_video:streaming-profiles/m_generation:video/m_generation:video-prompts/m_analysis:video",
};

// Old tool names still accepted in a selection, mapped to the current name.
export const ALIASES: Record<string, string> = {};

export const ALL_PRESET = "all";
export const DEFAULT_PRESET = "default";
