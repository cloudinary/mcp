/*
 * Tool grouping data: modules, sub-modules and presets.
 */

const collections = [
  "add-collection-assets",
  "create-collection",
  "delete-collection",
  "get-collection",
  "get-collection-public-page",
  "list-collection-assets",
  "list-collection-public-pages",
  "list-collections",
  "publish-collection",
  "remove-collection-assets",
  "unpublish-collection-public-page",
  "update-collection",
  "update-collection-public-page",
];

const generation = ["generate-image", "generate-image-from-images"];

const generationTasks = ["get-generation-task"];

const videoGenerate = ["generate-video-from-image", "get-video-generation-job"];

const imageToVideoPrompts = [
  "create-image-to-video-prompt",
  "delete-image-to-video-prompt",
  "get-image-to-video-prompt",
  "list-image-to-video-prompts",
  "update-image-to-video-prompt",
];

// Module -> sub-module -> tool names. A tool may appear in several modules.
export const MODULES: Record<string, Record<string, string[]>> = {
  "asset-management": {
    upload: ["upload-asset", "sign-upload"],
    assets: [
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
    ],
    asset_metadata: [
      "manage-asset-context",
      "manage-asset-metadata",
      "manage-asset-tags",
    ],
    asset_relations: ["create-asset-relations", "delete-asset-relations"],
    folders: ["create-folder", "delete-folder", "move-folder", "search-folders"],
    search: ["search-assets", "visual-search-assets"],
    usage: ["get-usage-details"],
    collections,
    generation,
    tasks: generationTasks,
    video_generate: videoGenerate,
    image_to_video_prompts: imageToVideoPrompts,
  },
  "environment-config": {
    upload_presets: [
      "create-upload-preset",
      "delete-upload-preset",
      "get-upload-preset-details",
      "list-upload-presets",
      "update-upload-preset",
    ],
    upload_mappings: [
      "create-upload-mapping",
      "delete-upload-mapping",
      "list-upload-mappings",
      "update-upload-mapping",
    ],
    streaming_profiles: [
      "create-streaming-profile",
      "delete-streaming-profile",
      "get-streaming-profile",
      "list-streaming-profiles",
      "update-streaming-profile",
    ],
    transformations: [
      "create-transformation",
      "delete-transformation",
      "get-transformation-details",
      "list-transformations",
      "update-transformation",
    ],
    triggers: [
      "create-trigger",
      "delete-trigger",
      "list-triggers",
      "test-trigger",
      "update-trigger",
    ],
  },
  "structured-metadata": {
    metadata_fields: [
      "create-metadata-field",
      "delete-metadata-datasource-values",
      "delete-metadata-field",
      "get-metadata-field",
      "list-metadata-fields",
      "update-metadata-datasource-values",
      "update-metadata-field",
    ],
    metadata_rules: [
      "create-metadata-rule",
      "delete-metadata-rule",
      "list-metadata-rules",
      "update-metadata-rule",
    ],
  },
  analysis: {
    analysis: [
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
    ],
    tasks: ["tasks-get-status"],
  },
  "media-generation": {
    generation,
    tasks: generationTasks,
  },
  video: {
    video_canvas: [
      "create-canvas-applet",
      "delete-canvas-applet",
      "get-canvas-applet",
      "list-canvas-applets",
      "replace-canvas-applet",
    ],
    live_stream: [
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
    video_generate: videoGenerate,
    image_to_video_prompts: imageToVideoPrompts,
    ai_video_analysis: ["analyze-video", "get-video-analysis-job"],
    video_elements: [
      "delete-video-elements",
      "list-video-elements",
      "upload-video-element",
    ],
  },
};

// Preset -> tool names. The "all" preset is implicit.
export const PRESETS: Record<string, string[]> = {
  core: [
    "upload-asset",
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
};

// Old tool names still accepted in a selection, mapped to the current name.
export const ALIASES: Record<string, string> = {};

export const ALL_PRESET = "all";
export const DEFAULT_PRESET = "core";
