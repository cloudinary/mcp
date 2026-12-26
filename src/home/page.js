/*
 * The home page: choose tools, see their cost, and add the server to a client.
 */

import { buildPath, clients as installClients, DEFAULT_INLINE_SCHEMAS, hasDescription, levelOf as baseLevel, LEVELS, pathOf, qualityByModule, qualityOf, qualityValue, requestForms, resolve, serveCommand, stateOf } from "../mcp-server/selection/browser.js";

const manifest = JSON.parse(document.getElementById("home-manifest").textContent);
const config = JSON.parse(document.getElementById("home-config").textContent);
// Inside a chat client, the tool result sets the server and the tools.
const inApp = config.surface === "app";
if (inApp) document.documentElement.dataset.surface = "app";
const tools = manifest.tools;
const byName = new Map(tools.map((t) => [t.name, t]));
const allNames = tools.map((t) => t.name);
const presetNames = [...Object.keys(manifest.presets), "all"];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const MAIN = ["default", "essentials", "core", "all", "claude", "chatgpt"];
const GUIDE = "https://github.com/cloudinary/mcp/blob/main/TOOL_SELECTION.md";
// A drawing of what each app looks like; an app without one is shown without a preview.
const APP_PREVIEW = {
  "asset-gallery": `<div class="pv pv-gallery">${["#3448c5", "#0e9f8e", "#e0489b", "#e8770c", "#8b5cf6", "#4285f4"].map((c, i) => `<i style="--c:${c}">${i === 4 ? "&#9654;" : ""}</i>`).join("")}</div>`,
  "asset-details": `<div class="pv pv-details"><i></i><div><s style="width:80%"></s><s style="width:55%"></s><s style="width:65%"></s><p><em>product</em><em>summer</em></p></div></div>`,
  "asset-upload": `<div class="pv pv-upload"><div class="drop"><svg viewBox="0 0 24 24"><path d="M12 16V5M7 10l5-5 5 5M5 19h14"/></svg><span>Drop a file or paste a URL</span></div><div class="bar"><i></i></div></div>`,
};
const SKILL_HUES = ["#3448c5", "#0e9f8e", "#e0489b", "#e8770c", "#8b5cf6", "#4285f4", "#10a37f"];
const PRESET_LABEL = {
  default: "Default", essentials: "Essentials", core: "Core", all: "Everything", claude: "Claude directory", chatgpt: "ChatGPT directory",
  "asset-management": "Asset Management", "environment-config": "Environment Config", "structured-metadata": "Structured Metadata",
  analysis: "Analysis", "media-generation": "Media Generation", video: "Video",
};
// One line on what each preset is for; earlier servers share one line.
const PRESET_NOTE = {
  default: "Core tools in the list; every other tool found through search when needed.",
  essentials: "The most used tools in the list; every other tool found through search when needed.",
  core: "The everyday asset tools, all in the list.",
  all: "Every tool, all in the list.",
  claude: "Default without AI generation, as in the Claude directory.",
  chatgpt: "Core, as in the ChatGPT directory.",
};
const DOCS = "https://cloudinary.com/documentation/";
// What each module is, its icon, and the docs page of the module and of each sub-module.
const MODULES = {
  assets: { text: "Upload, find, rename, tag and delete the images, videos and files in the account.", docs: "upload_images", icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
    sub: { upload: "upload_images", manage: "admin_api", metadata: "contextual_metadata", relations: "relate_assets", folders: "folder_modes", search: "search_method", export: "image_upload_api_reference" } },
  collections: { text: "Group assets into collections and share them on public pages.", docs: "collections_api", icon: '<rect x="4" y="8" width="16" height="11" rx="2"/><path d="M7 5h10M9 2.5h6"/>',
    sub: { manage: "collections_api", assets: "collections_api", "public-pages": "dam_folders_collections_sharing" } },
  "structured-metadata": { text: "Define typed metadata fields and the rules that connect them.", docs: "structured_metadata", icon: '<path d="M3 12V5a2 2 0 012-2h7l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
    sub: { fields: "structured_metadata", rules: "conditional_metadata_rules_api" } },
  transformations: { text: "Resize, crop, convert and style assets, and save recipes as named transformations.", docs: "transformation_reference", icon: '<path d="M6 2v14a2 2 0 002 2h14M2 6h14a2 2 0 012 2v14"/>',
    sub: { delivery: "image_transformations", named: "named_transformations" } },
  generation: { text: "Create images from a prompt and turn images into video.", docs: "image_to_video_addon", icon: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M19 3v4M17 5h4"/>',
    sub: { video: "image_to_video_addon", "video-prompts": "image_to_video_addon" } },
  analysis: { text: "Describe, tag, moderate and inspect images and video with AI models.", docs: "analyze_api_reference", icon: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    sub: { image: "analyze_api_reference", video: "ai_video_analysis" } },
  video: { text: "Run live streams, build Video Canvas applets and manage streaming profiles.", docs: "video_live_streaming", icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    sub: { "live-streams": "video_live_streaming", canvas: "video_canvas", "streaming-profiles": "adaptive_bitrate_streaming" } },
  settings: { text: "Upload presets, upload mappings, webhooks and usage of the product environment.", docs: "upload_presets", icon: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    sub: { "upload-presets": "upload_presets", "upload-mappings": "fetch_remote_images", triggers: "notifications" } },
};
const docsLink = (page, text = "Docs") => page ? `<a class="docs" href="${DOCS}${page}" target="_blank" rel="noopener">${text} &#8599;</a>` : "";
const HUES = { assets: "#4f6bed", collections: "#0e9f8e", "structured-metadata": "#8b5cf6", transformations: "#e8770c", generation: "#e0489b", analysis: "#2e9e4f", video: "#e5484d", settings: "#64748b" };
const ICONS = {
  read: '<path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  write: '<path d="M10.5 2.5l3 3-8 8-3.5.5.5-3.5z"/>',
  destructive: '<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 8.5h6.6l.7-8.5M6.7 7v3.5M9.3 7v3.5"/>',
  nodestr: '<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 8.5h6.6l.7-8.5"/><path d="M2 14L14 2" stroke-width="1.8"/>',
  idem: '<path d="M2.5 7.5a5.5 5.5 0 019.6-3l1.4 1.5M13.5 3v3h-3M13.5 8.5a5.5 5.5 0 01-9.6 3L2.5 10M2.5 13v-3h3"/>',
  world: '<circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2.2 2 2.2 10 0 12M8 2c-2.2 2-2.2 10 0 12"/>',
};
const TIER_LABEL = { read: "Read", write: "Write", destructive: "Destructive" };
const icon = (name, label = "") => `<svg class="ti ${name}" viewBox="0 0 16 16" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${label ? `<title>${label}</title>` : ""}${ICONS[name]}</svg>`;

// Inline Markdown on escaped text: code, bold and links.
function mdInline(escaped) {
  const codes = [];
  return escaped.replace(/`([^`\n]+)`/g, (m, code) => { codes.push(code); return `@@CODE${codes.length - 1}@@`; })
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]*[^\s<).,;:])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>')
    .replace(/@@CODE(\d+)@@/g, (m, i) => `<code>${codes[i]}</code>`);
}
// Markdown to HTML for tool descriptions: paragraphs, headings, lists and code blocks.
function md(text) {
  const out = [];
  let para = [], list = null, code = null;
  const endPara = () => { if (para.length) out.push(`<p>${mdInline(esc(para.join(" ")))}</p>`); para = []; };
  const endList = () => { if (list) out.push(`<${list.tag}>${list.items.map((item) => `<li>${mdInline(esc(item))}</li>`).join("")}</${list.tag}>`); list = null; };
  for (const line of text.split("\n")) {
    const fence = /^\s*```/.test(line);
    if (code) { if (fence) { out.push(`<pre>${esc(code.join("\n"))}</pre>`); code = null; } else code.push(line); continue; }
    if (fence) { endPara(); endList(); code = []; continue; }
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*)$/), item = line.match(/^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/);
    if (heading) { endPara(); endList(); out.push(`<h4>${mdInline(esc(heading[1]))}</h4>`); }
    else if (item) { endPara(); const tag = item[1] ? "ol" : "ul"; if (list?.tag !== tag) { endList(); list = { tag, items: [] }; } list.items.push(item[2]); }
    else if (!line.trim()) { endPara(); endList(); }
    else if (list && /^\s+\S/.test(line)) list.items[list.items.length - 1] += " " + line.trim();
    else { endList(); para.push(line.trim()); }
  }
  if (code) out.push(`<pre>${esc(code.join("\n"))}</pre>`);
  endPara(); endList();
  return out.join("");
}

// How much of a text the model gets: the length of its start that is in the shortened text.
function keptLength(text, sent) {
  let i = 0, j = 0;
  while (i < text.length && j < sent.length) {
    if (/\s/.test(text[i]) && /\s/.test(sent[j])) { while (/\s/.test(text[i] ?? "")) i++; while (/\s/.test(sent[j] ?? "")) j++; }
    else if (text[i] === sent[j]) { i++; j++; }
    else break;
  }
  return [i, j];
}
// A tool description with the part the model does not get faded, and what the shortened one adds.
function fadedDescription(text, sent) {
  const [i, j] = keptLength(text, sent), added = sent.slice(j).replace(/^[.\s]+/, "");
  return md(text.slice(0, i)) + (added ? `<p class="added">${mdInline(esc(added))}</p>` : "") + (text.slice(i).trim() ? `<div class="gone">${md(text.slice(i))}</div>` : "");
}
function fadedText(text, sent) {
  const [i] = keptLength(text, sent);
  return mdInline(esc(text.slice(0, i))) + (i < text.length ? `<span class="gone">${mdInline(esc(text.slice(i)))}</span>` : "");
}

// Draws a JSON Schema as a tree of properties. With a shortened schema, what it leaves out is faded.
const TYPE_HUE = { string: "#2e9e4f", number: "#4f6bed", integer: "#4f6bed", boolean: "#8b5cf6", object: "#e8770c", array: "#0e9f8e", enum: "#e0489b", any: "#64748b" };
function plain(raw, root, depth = 0) {
  let s = raw ?? {}, nullable = false;
  for (let i = 0; i < 8 && typeof s.$ref === "string" && s.$ref.startsWith("#/"); i++) {
    const target = s.$ref.slice(2).split("/").reduce((at, key) => at?.[key.replace(/~1/g, "/").replace(/~0/g, "~")], root);
    if (!target) break;
    const { $ref, ...rest } = s; s = { ...target, ...rest };
  }
  const alts = s.anyOf ?? s.oneOf;
  if (alts) {
    const real = alts.filter((a) => a.type !== "null");
    nullable = real.length < alts.length;
    if (real.length === 1 && depth < 8) { const { anyOf, oneOf, ...rest } = s; const inner = plain(real[0], root, depth + 1); return { s: { ...inner.s, ...rest }, nullable: nullable || inner.nullable }; }
    if (nullable) s = { ...s, anyOf: real, oneOf: undefined };
  }
  if (Array.isArray(s.type) && s.type.includes("null")) { nullable = true; const t = s.type.filter((x) => x !== "null"); s = { ...s, type: t.length === 1 ? t[0] : t }; }
  return { s, nullable };
}
function typeOf(s, root, deep = true) {
  if (s.enum) return ["enum", "enum"];
  if (s.const !== undefined) return ["constant", "enum"];
  if (s.anyOf ?? s.oneOf) return ["one of", "any"];
  const t = Array.isArray(s.type) ? s.type : [s.type ?? (s.properties ? "object" : s.items ? "array" : "any")];
  if (t[0] === "array") return [deep ? `array of ${typeOf(plain(s.items, root).s, root, false)[0]}` : "array", "array"];
  return [t.join(" | "), t[0]];
}
function schemaNode(name, raw, root, required, depth, option = false, open = false, sent = undefined) {
  const { s, nullable } = plain(raw, root);
  const got = sent?.raw ? plain(sent.raw, sent.root).s : {}, gone = (kept) => sent && !kept ? "gone" : "";
  const inner = (part) => sent && { raw: part, root: sent.root };
  const [label, kind] = typeOf(s, root);
  let kids = "";
  if (depth < 9) {
    const item = kind === "array" ? plain(s.items, root).s : null, body = item ?? s, alts = body.anyOf ?? body.oneOf;
    const gotBody = item ? plain(got.items, sent?.root).s : got;
    if (body.properties) kids = Object.entries(body.properties).map(([k, v]) => schemaNode(k, v, root, (body.required ?? []).includes(k), depth + 1, false, false, inner(gotBody.properties?.[k]))).join("");
    else if (alts) kids = alts.map((v, i) => schemaNode(v.title ?? `Option ${i + 1}`, v, root, false, depth + 1, true, false, inner((gotBody.anyOf ?? gotBody.oneOf)?.[i]))).join("");
    if (body.additionalProperties && typeof body.additionalProperties === "object") kids += schemaNode("any other key", body.additionalProperties, root, false, depth + 1, true, false, inner(gotBody.additionalProperties));
  }
  const facts = [];
  if (s.enum) facts.push(...s.enum.slice(0, 14).map((v) => `<span class="val ${gone(got.enum)}">${esc(JSON.stringify(v))}</span>`), ...(s.enum.length > 14 ? [`<span class="more">+${s.enum.length - 14} more</span>`] : []));
  for (const [key, text] of [["const", "is"], ["default", "default"], ["format", "format"], ["pattern", "pattern"], ["minimum", "min"], ["maximum", "max"], ["exclusiveMinimum", "more than"], ["exclusiveMaximum", "less than"], ["minLength", "min length"], ["maxLength", "max length"], ["minItems", "min items"], ["maxItems", "max items"]])
    if (s[key] !== undefined) facts.push(`<span class="val ${gone(got[key] !== undefined)}"><b>${text}</b>${esc(typeof s[key] === "string" ? s[key] : JSON.stringify(s[key]))}</span>`);
  const count = kids ? (kids.match(/class="sn/g) ?? []).length : 0;
  const row = `<div class="line ${gone(sent?.raw)}"><span class="tw">&#9656;</span><span class="sk ${option ? "opt" : ""}">${esc(name)}</span><span class="ty" style="--c:${TYPE_HUE[kind] ?? TYPE_HUE.any}">${esc(label)}</span>${nullable ? `<span class="ty" style="--c:${TYPE_HUE.any}">or null</span>` : ""}${required ? `<span class="req">required</span>` : ""}${kids ? `<span class="more">${count} inside</span>` : ""}</div>
    ${s.description ? `<div class="sd">${sent ? fadedText(s.description, got.description ?? "") : mdInline(esc(s.description))}</div>` : ""}${facts.length ? `<div class="vals">${facts.join("")}</div>` : ""}`;
  return kids ? `<details class="sn" ${open ? "open" : ""}><summary>${row}</summary>${kids}</details>` : `<div class="sn leaf">${row}</div>`;
}
function schemaTree(schema, sent) {
  const { s } = plain(schema, schema);
  // A schema with only a few top fields shows what is inside them straight away.
  const fields = Object.entries(s.properties ?? {});
  if (fields.length) return `<div class="tree">${fields.map(([k, v]) => `<div class="sn">${schemaNode(k, v, schema, (s.required ?? []).includes(k), 1, false, fields.length <= 3, sent && { raw: plain(sent, sent).s.properties?.[k], root: sent })}</div>`).join("")}</div>`;
  return `<div class="tree"><div class="sn">${schemaNode("result", schema, schema, false, 0, true, true)}</div></div>`;
}
const colorJson = (value) => esc(JSON.stringify(value, null, 2)).replace(/(&quot;(?:\.|(?!&quot;).)*?&quot;)(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
  (m, str, colon, word, num) => str ? `<span class="${colon ? "jk" : "js"}">${str}</span>${colon ?? ""}` : word ? `<span class="jb">${word}</span>` : `<span class="jn">${num}</span>`);

// The tools the drawer steps through: those shown in open cards, in page order.
let visibleTools = [];
const title = (s) => s.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

// Shows a hover card next to an element, above it when there is room.
function placeTip(tip, el) {
  tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const above = r.top - h - 10 > 8;
  tip.style.left = left + "px"; tip.style.top = (above ? r.top - h - 10 : r.bottom + 10) + "px";
  tip.style.setProperty("--ax", (r.left + r.width / 2 - left) + "px"); tip.dataset.side = above ? "above" : "below";
}

// What each preset serves.
const presetSets = Object.fromEntries(presetNames.map((p) => {
  const r = resolve(manifest, "/mcp/t_" + p);
  return [p, { named: new Set(r.named), dynamic: new Set(r.dynamic) }];
}));

const state = {
  st: new Map(),            // tool -> "L" listed | "D" on demand | "O" off
  readonly: false, noDestructive: false,
  level: 2, format: "json", quality: "max", qualities: {}, inline: false, outs: false, public: false,
  server: config.surface === "local" ? "local" : "hosted",
  origin: inApp ? "" : location.origin,
  auth: "oauth", custom: false, launch: "flags", run: "stdio",
  detail: null, fullDesc: false, loaded: false, schemaTab: "input", schemaRaw: false,
  open: new Set(), q: "", editing: false, error: "", client: "cursor", hover: null,
};

const LEVEL_NOTES = {
  max: "Complete tool definitions.",
  best: "Every parameter, with the first sentence of its text.",
  good: "Every parameter, with a sentence only where the model writes free text.",
  eco: "Mandatory and common parameters. The other names are listed, and the model can ask for them.",
  low: "Only the name and summary of each tool.",
};
const qualityNote = (q) => !hasDescription(q) ? LEVEL_NOTES[q]
  : baseLevel(q) === "low" ? "Only the name and complete description of each tool."
  : `${LEVEL_NOTES[baseLevel(q)]} Tool descriptions are complete.`;

const CLAUDE_CHARS_PER_TOKEN = 2.75, GPT_CHARS_PER_TOKEN = 4.4;

// Reads tools/list for a selection from the server, without credentials.
async function listTools(path) {
  const res = await fetch(path + "/fl_public", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(String(res.status));
  const text = await res.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice(6) : text).result.tools;
}

// The served definitions and their sizes in characters; null until loaded, or when the server is not reachable.
let live = null;

// Calls a tool of the server through the chat client; set once the client is connected.
let hostCall = null;
// Definitions read one tool at a time inside a chat client; null when the read failed.
const appDefs = new Map();
const appDefsAsked = new Set();
function loadAppDef(name) {
  if (!hostCall || appDefsAsked.has(name)) return;
  appDefsAsked.add(name);
  hostCall("describe-mcp-tool", { tool: name }).then((r) => {
    const tool = r?.structuredContent;
    if (r?.isError || !tool?.inputSchema) throw new Error("no definition");
    const { outputSchema, ...def } = tool;
    appDefs.set(name, { tool, input: JSON.stringify(tool.inputSchema).length, out: outputSchema ? JSON.stringify(outputSchema).length : 0 });
  }).catch(() => appDefs.set(name, null)).then(render);
}
// Shortened definitions read from the server, by path; null when the read failed.
const shortDefs = new Map();
function shortDef(name, quality, parameters = {}) {
  const path = `/mcp/op_${name},q_${qualityValue(quality)}${Object.entries(parameters).map(([p, level]) => `/op_${name}.${p},q_${qualityValue(level)}`).join("")}`;
  if (!shortDefs.has(path)) {
    shortDefs.set(path, undefined);
    listTools(path).then((list) => list.find((tool) => tool.name === name) ?? null).catch(() => null)
      .then((tool) => { shortDefs.set(path, tool); render(); });
  }
  return shortDefs.get(path);
}
async function loadLive() {
  const defs = new Map(), dynamic = {};
  for (const tool of await listTools("/mcp/all/fl_output_schemas")) {
    const { outputSchema, ...def } = tool;
    const chars = JSON.stringify(def).length;
    defs.set(tool.name, {
      tool, chars,
      desc: (tool.description ?? "").length,
      input: JSON.stringify(tool.inputSchema ?? {}).length,
      out: outputSchema ? JSON.stringify(tool).length - chars : 0,
    });
  }
  await Promise.all([1, 2, 3].flatMap((level) => ["", "i"].map(async (inline) => {
    const list = await listTools(`/mcp/all,fl_dynamic:${level}${inline ? "/fl_inline_schemas" : ""}`);
    dynamic[level + inline] = Object.fromEntries(list.map((tool) => [tool.name, JSON.stringify(tool).length]));
  })));
  live = { defs, dynamic };
}

// The tools with a level or parameters of their own. Without a level, a tool follows the level of every tool.
const ownLevels = ({ quality = "max", qualities = {} }) => Object.fromEntries(Object.entries(qualities).map(([name, { level, ...own }]) =>
  [name, level === quality ? own : { ...own, level }]));

// Loads a server path into the state through the server's own parser.
function load(path) {
  const r = stateOf(manifest, path);
  for (const n of allNames) state.st.set(n, r.listed.has(n) ? "L" : r.demand.has(n) ? "D" : "O");
  Object.assign(state, { preset: r.preset, readonly: r.readonly, noDestructive: r.noDestructive, level: r.level, format: r.format, quality: r.quality ?? "max", qualities: ownLevels(r), inline: r.inline, outs: r.outs, public: !!r.public });
}

const blocked = (t) => (state.readonly && t.tier !== "read") || (state.noDestructive && t.tier === "destructive");
const eff = (name) => blocked(byName.get(name)) ? "O" : state.st.get(name);

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const subset = (a, b) => [...a].every((x) => b.has(x));

// The shortest path for the state, checked against the parser.
const build = () => buildPath(manifest, {
  listed: new Set(allNames.filter((n) => state.st.get(n) === "L")),
  demand: new Set(allNames.filter((n) => state.st.get(n) === "D")),
  readonly: state.readonly, noDestructive: state.noDestructive,
  level: state.level, format: state.format, quality: state.quality, qualities: Object.fromEntries(Object.entries(state.qualities).map(([n, own]) => [n, { level: state.quality, ...own }])), inline: state.inline, outs: state.outs, public: state.public && state.server === "hosted",
  preset: state.preset,
});

// The level a tool's definition is served at.
const levelOf = (name, all = state.quality) => state.qualities[name]?.level ?? all;

// The size of a definition in characters, at a level.
const sizeOf = (n, level) => byName.get(n).sizes[level][0] + byName.get(n).sizes[level][1];
const fullChars = (n) => live ? live.defs.get(n)?.chars ?? 0 : sizeOf(n, "max");
// On demand, a tool at low is described at eco.
const servedAt = (n, level) => eff(n) === "D" && baseLevel(level) === "low" ? qualityOf("eco", hasDescription(level)) : level;
const charsAt = (n, level) => fullChars(n) - sizeOf(n, "max") + sizeOf(n, servedAt(n, level));
const toolChars = (n) => charsAt(n, levelOf(n));
// The cost of a tool at each level, with its description kept whole when it is now.
const tokensAt = (n) => (level) => charsAt(n, qualityOf(level, hasDescription(levelOf(n)))) / CLAUDE_CHARS_PER_TOKEN;

const hit = (t) => { const q = state.q.trim().toLowerCase(); return !q || t.name.includes(q) || t.summary.toLowerCase().includes(q) || t.module.includes(q) || t.subModule.includes(q); };

// The tools a level is set for: a tool, or the tools shown and not off in a module ("m:assets") or sub-module ("s:assets:upload").
function toolsOf(key) {
  const [kind, module, sub] = key.split(":");
  if (!module) return [key];
  return (kind === "m" ? Object.values(manifest.modules[module]).flat() : manifest.modules[module][sub]).filter((n) => eff(n) !== "O" && hit(byName.get(n)));
}
// The level the tools of a key share; undefined when they differ.
const qualityOn = (key) => {
  if (key === "all") return state.quality;
  const levels = new Set(toolsOf(key).map((n) => levelOf(n)));
  return levels.size === 1 ? [...levels][0] : undefined;
};
// The cost of the whole list at a level; set when the page is drawn.
let listTokens = () => 0;
const costOf = (key) => key === "all" ? listTokens : (level) => toolsOf(key).reduce((total, n) => total + tokensAt(n)(level), 0);

// Sets the level of every tool ("all"), or of the tools of a key.
function setQuality(key, quality) {
  if (key === "all") state.quality = quality;
  else for (const name of toolsOf(key)) {
    const { level: _, ...own } = state.qualities[name] ?? {};
    if (quality !== state.quality) own.level = quality;
    if (Object.keys(own).length) state.qualities[name] = own; else delete state.qualities[name];
  }
  render();
}

// Draws the level of a key as small bars; hatched up to the fullest level when its tools differ.
function bars(key, label) {
  const names = toolsOf(key);
  if (names.length === 0) return "";
  const quality = qualityOn(key), full = Math.max(...names.map((n) => LEVELS.indexOf(baseLevel(levelOf(n)))));
  return `<span class="bars ${key === "all" || names.some((n) => state.qualities[n]) ? "own" : ""} ${quality ? "" : "mixed"}" data-steps="${key}" data-bars>${LEVELS.map((q, i) => `<i class="${i <= full ? "f" : ""}" style="height:${4 + i * 3}px"></i>`).join("")}${levelInput(quality ?? LEVELS[full], costOf(key), label, false, !quality)}</span>`;
}

// Draws the levels as steps to drag across, as tall as what they cost; a range input takes the keyboard.
const levelName = (q) => baseLevel(q)[0].toUpperCase() + baseLevel(q).slice(1);
function steps({ key, quality, tokensAt, partsAt, label, height, disabled = false }) {
  const most = Math.max(...LEVELS.map(tokensAt)) || 1, current = baseLevel(quality);
  return `<div class="steps" data-steps="${key}" ${disabled ? "data-off" : ""}>${LEVELS.map((q) => `<span class="step ${q === current ? "on" : ""}"><small>${short(tokensAt(q))}</small><span class="bar" style="height:${Math.max(3, Math.round(tokensAt(q) / most * height))}px">${partsAt ? partsAt(q).map(([hue, size]) => `<i style="background:${hue};flex:${size}"></i>`).join("") : ""}</span>${levelName(q)}</span>`).join("")}
    ${levelInput(quality, tokensAt, label, disabled)}</div>`;
}
const levelInput = (quality, tokensAt, label, disabled, mixed = false) =>
  `<input type="range" min="0" max="${LEVELS.length - 1}" value="${LEVELS.indexOf(baseLevel(quality))}" aria-label="${label}" aria-valuetext="${mixed ? "Mixed, up to " : ""}${levelName(quality)}, about ${fmt(Math.round(tokensAt(baseLevel(quality))))} tokens" ${disabled ? "disabled" : ""}>`;

function metaTools(wantL, wantD, all = state.quality) {
  if (wantD.size === 0) return [...wantL].some((n) => levelOf(n, all) !== "max" || state.qualities[n]?.parameters) ? ["describe-tool"] : [];
  if (state.level === 1) return ["cloudinary"];
  if (state.level === 3) return ["search-tools", "describe-tool", "execute"];
  const tiers = new Set([...wantD].map((n) => byName.get(n).tier));
  return ["search-tools", "describe-tool", ...["read", "write", "destructive"].filter((t) => tiers.has(t)).map((t) => "execute-" + t)];
}

const fmt = (n) => n.toLocaleString("en-US");
const tokens = (n) => Math.round(n / 100) * 100;
const short = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + "k" : String(Math.round(n));

function render() {
  const b = build();
  const path = pathOf(b.comps);
  const url = state.origin + path;
  try { history.replaceState(null, "", "#" + path); } catch { /* a sandboxed frame has no history */ }

  // Address
  const lit = new Set(state.hover !== null && b.comps[state.hover]?.tools || []);
  if (state.editing) {
    $("address").innerHTML = `<input id="edit" value="${esc(path)}" aria-label="Server path" spellcheck="false">
      <div class="acts"><button class="btn primary" id="apply">Apply</button><button class="btn" id="cancel">Cancel</button></div>`;
    const input = $("edit");
    input.focus(); input.select();
    const apply = () => {
      try { load(input.value.trim().replace(/^https?:\/\/[^/]+/, "")); state.error = ""; state.editing = false; }
      catch (e) { state.error = e.message; }
      render();
    };
    input.onkeydown = (e) => { if (e.key === "Enter") apply(); if (e.key === "Escape") { state.editing = false; state.error = ""; render(); } };
    $("apply").onclick = apply;
    $("cancel").onclick = () => { state.editing = false; state.error = ""; render(); };
  } else {
    $("address").innerHTML = `<div class="parts"><span class="origin">${esc(state.origin)}</span><span>/mcp</span>${
      b.comps.map((c, i) => `<span class="sep">/</span><button class="seg ${c.kind}" data-i="${i}">${esc(c.text).replaceAll(",", ",<wbr>")}</button>`).join("")
    }</div><div class="acts"><button class="btn" id="editbtn">Edit</button><button class="btn" id="copy">Copy URL</button><button class="btn primary" id="connectbtn">Add to a client</button></div>`;
    $("connectbtn").onclick = () => $("install").scrollIntoView({ behavior: "smooth" });
    $("editbtn").onclick = () => { state.editing = true; render(); };
    $("copy").onclick = (e) => copy(url, e.target, "Copy URL");
    document.querySelectorAll(".seg").forEach((el) => {
      const set = (v) => { if (state.hover !== v) { state.hover = v; render(); } };
      el.onmouseenter = el.onfocus = () => set(+el.dataset.i);
      el.onmouseleave = el.onblur = () => set(null);
    });
  }

  // Line under the address
  const off = allNames.length - b.wantL.size - b.wantD.size;
  $("under").innerHTML = state.error ? `<span class="bad">${esc(state.error)}</span>`
    : b.empty ? `<span class="bad">No tools selected. A URL cannot serve an empty set; choose at least one tool.</span>`
    : state.hover !== null && b.comps[state.hover] ? `<span class="explain">${esc(b.comps[state.hover].say)}</span>`
    : `<span><b>${b.wantL.size}</b> listed</span><span><b>${b.wantD.size}</b> on demand</span><span><b>${off}</b> off</span>
       ${b.verified ? `<span class="ok">Checked against the server's parser</span>` : `<span class="bad">This URL does not match the selection</span>`}
       ${b.isDefault ? `<span>This is the default: no selection needed.</span>` : ""}`;

  // Presets
  const active = [state.preset, ...presetNames].find((p) => p && !state.readonly && !state.noDestructive && sameSet(presetSets[p].named, b.wantL) && sameSet(presetSets[p].dynamic, b.wantD));
  const chipOf = (attrs, label, on, listed, demand) => `<span class="chipw ${on ? "on" : ""}"><button class="chip" ${attrs} aria-pressed="${on}">${label}<small>${listed.size}${demand.size ? " + " + demand.size : ""}</small></button>${on ? '<span id="presetbars"></span>' : ""}</span>`;
  const chip = (p) => chipOf(`data-p="${p}"`, PRESET_LABEL[p] ?? title(p), active === p, presetSets[p].named, presetSets[p].dynamic);
  $("start").innerHTML = `<span class="lead">Start from</span>${MAIN.map(chip).join("")}${active || b.empty ? "" : chipOf('id="ownchip"', "Your selection", true, b.wantL, b.wantD)}<span class="break"></span><span class="lead">Earlier servers</span>${presetNames.filter((p) => !MAIN.includes(p)).map(chip).join("")}<span class="note">This server replaces the earlier Cloudinary MCP servers: pick one to keep its tools.</span>`;
  if ($("ownchip")) $("ownchip").onclick = () => { state.custom = true; render(); };
  // Another preset keeps the level of every tool.
  document.querySelectorAll(".chip[data-p]").forEach((el) => el.onclick = () => { const { quality } = state; load(el.dataset.p === "default" ? "/mcp" : "/mcp/" + el.dataset.p); state.quality = quality; state.error = ""; render(); });
  // Hover card for a preset: what it is for, and its tools per module.
  const presetTip = (el) => {
    if (!matchMedia("(hover: hover)").matches) return;
    const p = el.dataset.p, set = presetSets[p], tip = $("wtip");
    const rows = Object.entries(manifest.modules).map(([m, subs]) => {
      const names = Object.values(subs).flat(), l = names.filter((n) => set.named.has(n)).length, d = names.filter((n) => set.dynamic.has(n)).length;
      return l || d ? `<div class="pt-row"><i class="dot" style="background:${HUES[m] ?? "var(--brand)"};margin:0"></i><span>${title(m)}</span>${l ? `<b>${l}</b>` : "<i></i>"}${d ? `<em>${d}</em>` : set.dynamic.size ? "<i></i>" : ""}</div>` : "";
    }).join("");
    tip.style.setProperty("--hue", "var(--brand)");
    tip.innerHTML = `<div class="wt-name" style="font-family:inherit;margin-top:0">${PRESET_LABEL[p] ?? title(p)}</div>
      <div class="wt-sum">${PRESET_NOTE[p] ?? `The tools of the earlier ${PRESET_LABEL[p] ?? title(p)} server.`}</div>
      <code class="pt-url">${p === "default" ? "/mcp" : "/mcp/" + p}${typeof manifest.presets[p] === "string" ? " = /mcp/" + manifest.presets[p].replace(/\bt_/g, "") : ""}</code>
      <div class="pt-rows">${rows}</div>
      <div class="wt-foot pt-row"><span>Total</span><b>${set.named.size}</b>${set.dynamic.size ? `<em>${set.dynamic.size}</em>` : ""}</div>
      <div class="pt-key"><span><b></b>listed</span>${set.dynamic.size ? "<span><em></em>on demand</span>" : ""}</div>`;
    placeTip(tip, el);
  };
  document.querySelectorAll(".chip[data-p]").forEach((el) => { el.onmouseenter = el.onfocus = () => presetTip(el); el.onmouseleave = el.onblur = () => { $("wtip").hidden = true; }; });

  // Cards
  const q = state.q.trim().toLowerCase();
  const STATES = [["L", "Listed", "l"], ["D", "On demand", "d"], ["O", "Off", "o"]];
  const tri = (key, cur, disabled) => `<span class="tri" role="group">${STATES.map(([v, text, c]) =>
    `<button class="${c}" data-set="${key}" data-v="${v}" aria-pressed="${cur === v}" ${disabled ? "disabled" : ""}>${text}</button>`).join("")}</span>`;
  const mini = (key, cur) => `<span class="mini" role="group">${STATES.map(([v, text, c]) =>
    `<button data-set="${key}" data-v="${v}" aria-pressed="${cur === v}" aria-label="${text}" title="${text}"><i class="dot ${c}"></i></button>`).join("")}</span>`;
  const common = (names) => { const s = new Set(names.map(eff)); return s.size === 1 ? [...s][0] : ""; };
  const charsIn = (names) => names.reduce((total, n) => total + toolChars(n), 0);
  const claude = (names) => "~" + short(charsIn(names) / CLAUDE_CHARS_PER_TOKEN);
  const stack = (names) => { const all = charsIn(names) || 1; return `<span class="stack">${["L", "D"].map((v) => `<i class="${v.toLowerCase()}" style="width:${charsIn(names.filter((n) => eff(n) === v)) / all * 100}%"></i>`).join("")}</span>`; };
  const next = { L: "D", D: "O", O: "L" };
  const cards = [];
  visibleTools = [];
  const groupsOf = (m, subs, info) => {
    let g = `<div class="groups">`;
    for (const [s, all] of Object.entries(subs)) {
      const names = all.filter((n) => hit(byName.get(n)));
      if (names.length === 0) continue;
      g += `<div class="group"><h3><span>${title(s)}</span>${docsLink(info.sub[s])}${bars("s:" + m + ":" + s, `Definitions of ${title(m)}, ${title(s)}`)}${mini("s:" + m + ":" + s, common(names))}</h3>`;
      for (const n of names) {
        const t = byName.get(n), e = eff(n);
        visibleTools.push(n);
        g += `<div class="toolrow ${lit.has(n) ? "lit" : ""} ${state.detail === n ? "cur" : ""} ${e === "O" ? "dim" : ""}">
          <button class="cyc" data-set="t:${n}" data-v="${next[e]}" ${blocked(t) ? "disabled" : ""} aria-label="${n}: ${STATES.find(([v]) => v === e)[1]}. Change" title="${STATES.find(([v]) => v === e)[1]}"><i class="dot ${e.toLowerCase()}"></i></button>
          ${icon(t.tier, TIER_LABEL[t.tier])}<button class="n" data-detail="${n}" title="${esc(t.summary)}">${n}</button>${bars(n, `Definition of ${n}`)}<span class="t ${toolChars(n) / CLAUDE_CHARS_PER_TOKEN >= 4000 ? "heavy" : ""}" ${toolChars(n) / CLAUDE_CHARS_PER_TOKEN >= 4000 ? 'title="A large definition"' : ""}>~${short(toolChars(n) / CLAUDE_CHARS_PER_TOKEN)}</span></div>`;
      }
      g += `</div>`;
    }
    return g + `</div>`;
  };
  for (const [m, subs] of Object.entries(manifest.modules)) {
    const mnames = Object.values(subs).flat().filter((n) => hit(byName.get(n)));
    if (mnames.length === 0) continue;
    const open = !!q || state.open.has(m), info = MODULES[m] ?? { text: "", sub: {}, icon: "" };
    const head = `<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true">${info.icon}</svg></span>
        <div><div class="title">${title(m)}</div><div class="meta">${mnames.length} tools &middot; ${claude(mnames)} tokens</div></div>
        ${docsLink(info.docs)}`;
    cards.push({ open, html: `<div class="card ${open ? "open" : ""} ${!open && mnames.some((n) => lit.has(n)) ? "lit" : ""}" data-card="${m}" style="--hue:${HUES[m] ?? "var(--brand)"};view-transition-name:card-${m}">
      <div class="head" data-open="${m}">${head}</div>
      <p>${info.text}</p>
      <div class="stackrow">${stack(mnames)}${bars("m:" + m, `Definitions of ${title(m)}`)}</div>
      ${open ? groupsOf(m, subs, info) : `<div class="subs">${Object.entries(subs).map(([s, all]) => { const names = all.filter((n) => hit(byName.get(n))); return names.length ? `<button class="sub ${common(names) || "M"}" data-open="${m}">${title(s)}<small>${names.length}</small></button>` : ""; }).join("")}</div>`}
      <div class="foot">${tri("m:" + m, common(mnames))}<button class="link" data-open="${m}">${q ? "" : open ? "Hide tools" : common(mnames) ? "Show tools" : "Mixed &middot; Show tools"}</button></div></div>` });
  }
  // An opened card takes a full row, placed above the row it was in; the cards of that row follow it.
  const columns = getComputedStyle($("tree")).gridTemplateColumns.split(" ").length;
  const ordered = [];
  let inRow = 0;
  for (const card of cards) {
    if (card.open) ordered.splice(ordered.length - inRow, 0, card.html);
    else { ordered.push(card.html); inRow = (inRow + 1) % columns; }
  }
  state.columns = columns;
  $("tree").innerHTML = ordered.join("") || `<div class="none">No tools match "${esc(state.q)}".</div>`;
  $("tierlegend").innerHTML = Object.keys(TIER_LABEL).map((tier) => `<span style="margin-left:10px">${icon(tier)}${TIER_LABEL[tier]}</span>`).join("");

  // Tool details
  const dt = state.detail && byName.get(state.detail);
  $("detail").hidden = !dt;
  if (!dt) $("detail").dataset.key = "";
  if (dt) {
    if (inApp) loadAppDef(dt.name);
    const d = live?.defs.get(dt.name) ?? appDefs.get(dt.name), text = d?.tool.description ?? dt.summary, long = text.length > 420;
    const sub = Object.keys(manifest.modules[dt.module] ?? {}).find((x) => manifest.modules[dt.module][x].includes(dt.name)) ?? dt.subModule;
    const at = visibleTools.indexOf(dt.name), c = toolChars(dt.name), e = eff(dt.name);
    const gone = inApp ? (appDefs.has(dt.name) || !hostCall ? "Schemas are shown on the server's home page." : "Loading the schema&hellip;") : `Not loaded from ${esc(state.origin)}`;
    const a = d?.tool.annotations ?? {};
    const hints = d ? [
      a.readOnlyHint ? ["read", "read", "Read-only", "Does not change anything"] : a.destructiveHint ? ["destructive", "destructive", "Destructive", "Can delete or overwrite data"] : ["write", "write", "Writes data", "Creates or changes data"],
      a.idempotentHint ? ["idem", "idem", "Safe to repeat", "Calling it again with the same input changes nothing more"] : null,
      a.openWorldHint ? ["world", "world", "Reaches outside systems", "Works with systems beyond the Cloudinary account"] : null,
    ].filter(Boolean) : [[dt.tier, dt.tier, TIER_LABEL[dt.tier], ""]];
    const share = e === "L" ? (c / (charsIn([...b.wantL]) || 1) * 100).toFixed(1) : "0";
    const tab = state.schemaTab === "output" ? "output" : "input", shown = tab === "input" ? d?.tool.inputSchema : d?.tool.outputSchema;
    const level = levelOf(dt.name), own = state.qualities[dt.name], shortened = baseLevel(level) !== "max" || own?.parameters;
    // Read every level at once, so dragging shows each one without a wait.
    if (live && e !== "O") for (const q of LEVELS.slice(0, -1)) shortDef(dt.name, servedAt(dt.name, qualityOf(q, hasDescription(level))), own?.parameters);
    const sent = live && shortened && e !== "O" ? shortDef(dt.name, servedAt(dt.name, level), own?.parameters) : undefined;
    const sentText = sent && (e === "D" ? sent.description.replace(/\s*Full parameters: [^.]*\.$/, "") : sent.description);
    const whole = byName.get(dt.name).sizes, descCost = whole[qualityOf(baseLevel(level), true)][0] - whole[baseLevel(level)][0];
    const key = JSON.stringify([dt.name, e, blocked(dt), state.fullDesc, tab, state.schemaRaw, !!d, level, state.quality, own, !!sent, appDefs.has(dt.name), at, visibleTools.length, share]);
    if ($("detail").dataset.key !== key) {
      // The same schema keeps its expanded fields and its scroll position when the drawer is redrawn.
      const view = JSON.stringify([dt.name, tab, state.schemaRaw]), same = $("detail").dataset.view === view;
      const wasOpen = same ? [...$("detail").querySelectorAll(".tree details")].map((el) => el.open) : null, scrolled = same ? $("detail").querySelector(".body")?.scrollTop ?? 0 : 0;
      $("detail").dataset.key = key; $("detail").dataset.view = view;
      $("detail").innerHTML = `<header>
        <div class="crumbs"><i class="dot" style="background:${HUES[dt.module] ?? "var(--brand)"};margin:0"></i>${title(dt.module)} &rsaquo; ${title(sub)} ${docsLink(MODULES[dt.module]?.sub[sub], title(sub) + " docs")}
          <span class="dnav">${at >= 0 ? `<span>${at + 1} of ${visibleTools.length}</span>` : ""}<button class="btn" data-detail="${visibleTools[at - 1] ?? ""}" aria-label="Previous tool" ${at > 0 ? "" : "disabled"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button><button class="btn" data-detail="${visibleTools[at + 1] ?? ""}" aria-label="Next tool" ${at >= 0 && at < visibleTools.length - 1 ? "" : "disabled"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg></button><button class="btn x" id="closedetail" aria-label="Close" title="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span></div>
        <div class="th"><span class="tname">${dt.name}</span><span style="flex:1"></span>${tri("t:" + dt.name, e, blocked(dt))}</div>
        <div class="hints">${hints.map(([cls, ic, text, tip]) => `<span class="hint ${cls}" title="${tip}">${icon(ic)}${text}</span>`).join("")}</div>
      </header>
      <div class="body">
        <div class="cost"><div class="sizes">
          <div class="size"><b>~${fmt(Math.round(c / CLAUDE_CHARS_PER_TOKEN))}</b><span>tokens in Claude</span></div>
          <div class="size"><b>~${fmt(Math.round(c / GPT_CHARS_PER_TOKEN))}</b><span>tokens in ChatGPT</span></div>
          <div class="size"><b>${fmt(c)}</b><span>characters</span></div>
          <div class="size"><b>${share}%</b><span>of the listed tools</span></div>
        </div>
        ${steps({ key: dt.name, quality: level, tokensAt: tokensAt(dt.name), label: `Definition of ${dt.name}`, height: 64, disabled: e === "O" })}</div>
        <p class="note">${e === "O" ? "This tool is off." : `<b>${levelName(level)}</b>${own ? ", for this tool only" : ", same as every tool"}. ${qualityNote(level)}${!shortened ? "" : sent ? " Faded text is not sent to the model." : " Below is the full definition."}${own ? ` <button class="link act" id="followall">Same as every tool (${levelName(state.quality)})</button>` : ""}`}</p>
        <h3>Description${e !== "O" && descCost > 0 ? `<button class="link act" id="keepdesc">${hasDescription(level) ? "Shorten it" : `Keep all of it (+${short(descCost / CLAUDE_CHARS_PER_TOKEN)} tokens)`}</button>` : ""}</h3><div class="desc md ${long && !state.fullDesc ? "clamp" : ""}">${sent ? fadedDescription(text, sentText) : md(text)}</div>
        ${long ? `<button class="all" id="alldesc">${state.fullDesc ? "Show less" : "Show full description"}</button>` : ""}
        <div class="stabs" role="tablist">
          <button class="tab" role="tab" data-tab="input" aria-selected="${tab === "input"}">Input<small>${sent ? fmt(JSON.stringify(sent.inputSchema).length) + " characters" : d ? fmt(d.input) + " characters" : ""}</small></button>
          <button class="tab" role="tab" data-tab="output" aria-selected="${tab === "output"}">Output<small>${d ? (d.tool.outputSchema ? fmt(d.out) + " characters" : "none") : ""}</small></button>
          <span class="sp"></span>
          <span class="tri" role="group" aria-label="Schema view"><button class="o" data-raw="0" aria-pressed="${!state.schemaRaw}">Tree</button><button class="o" data-raw="1" aria-pressed="${state.schemaRaw}">JSON</button></span>
        </div>
        ${!d ? `<p class="note">${gone}</p>` : !shown ? `<p class="note">This tool declares no output schema.</p>` : state.schemaRaw ? `<pre class="raw">${colorJson(tab === "input" && sent ? sent.inputSchema : shown)}</pre>` : schemaTree(shown, tab === "input" ? sent?.inputSchema : undefined)}
        <p class="note" style="margin-top:14px"><kbd>&uarr;</kbd> <kbd>&darr;</kbd> previous and next tool &nbsp; <kbd>Esc</kbd> close. Token counts are estimates.</p>
      </div>`;
      if (wasOpen) $("detail").querySelectorAll(".tree details").forEach((el, i) => { if (wasOpen[i] !== undefined) el.open = wasOpen[i]; });
      $("detail").querySelector(".body").scrollTop = scrolled;
    }
    $("detail").querySelectorAll("[data-tab]").forEach((el) => el.onclick = () => { state.schemaTab = el.dataset.tab; render(); });
    $("detail").querySelectorAll("[data-raw]").forEach((el) => el.onclick = () => { state.schemaRaw = el.dataset.raw === "1"; render(); });
    $("closedetail").onclick = () => { state.detail = null; render(); };
    if ($("followall")) $("followall").onclick = () => { delete state.qualities[dt.name]; render(); };
    if ($("keepdesc")) $("keepdesc").onclick = () => setQuality(dt.name, qualityOf(baseLevel(levelOf(dt.name)), !hasDescription(levelOf(dt.name))));
    if (long) $("alldesc").onclick = () => { state.fullDesc = !state.fullDesc; render(); };
  }

  document.querySelectorAll("[data-open]").forEach((el) => el.onclick = (e) => { if (e.target.closest("a, [data-steps]")) return; const k = el.dataset.open, flip = () => { if (state.open.has(k)) state.open.delete(k); else state.open.add(k); render(); };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(flip); else flip(); });
  document.querySelectorAll("[data-detail]").forEach((el) => el.onclick = () => { if (el.dataset.detail) { state.detail = el.dataset.detail; state.fullDesc = false; render(); } });
  document.querySelectorAll("[data-set]").forEach((el) => el.onclick = () => {
    const [kind, ...restKey] = el.dataset.set.split(":"), key = restKey.join(":");
    const names = kind === "t" ? [key] : kind === "m" ? Object.values(manifest.modules[key]).flat() : manifest.modules[key.split(":")[0]][key.split(":")[1]];
    names.filter((n) => kind === "t" || hit(byName.get(n))).forEach((n) => state.st.set(n, el.dataset.v));
    state.error = ""; render();
  });

  // Context cost
  const meta = metaTools(b.wantL, b.wantD);
  const dynKey = state.level + (state.inline ? "i" : "");
  const listed = [...b.wantL];
  const sum = (names, of) => names.reduce((total, n) => total + of(n), 0);
  const charsOf = toolChars;
  const metaSize = (names) => live ? sum(names, (n) => live.dynamic[dynKey]?.[n] ?? live.dynamic["2"]?.[n] ?? 0) : 0;
  const metaChars = metaSize(meta);
  const outChars = live && state.outs ? sum(listed, (n) => live.defs.get(n)?.out ?? 0) : 0;
  const defChars = sum(listed, charsOf);
  const chars = defChars + metaChars + outChars;
  const total = sum(allNames, fullChars);
  const both = (c) => `~${fmt(tokens(c / CLAUDE_CHARS_PER_TOKEN))} tokens in Claude and ~${fmt(tokens(c / GPT_CHARS_PER_TOKEN))} in ChatGPT`;
  $("costclaude").textContent = "~" + fmt(tokens(chars / CLAUDE_CHARS_PER_TOKEN));
  $("costgpt").textContent = "~" + fmt(tokens(chars / GPT_CHARS_PER_TOKEN));
  const parts = Object.keys(manifest.modules).map((m) => [title(m), HUES[m] ?? "var(--brand)", sum(listed.filter((n) => byName.get(n).module === m), charsOf)]);
  if (metaChars) parts.push([b.wantD.size ? "On demand tools" : "describe-tool", "var(--demand-line)", metaChars]);
  if (outChars) parts.push(["Output schemas", "var(--text-3)", outChars]);
  // The list at each level; tools with their own level stay as they are.
  const partsAt = (level) => {
    const q = qualityOf(level, hasDescription(state.quality)), of = (n) => charsAt(n, levelOf(n, q));
    return [...Object.keys(manifest.modules).map((m) => [HUES[m] ?? "var(--brand)", sum(listed.filter((n) => byName.get(n).module === m), of)]),
      ["var(--demand-line)", metaSize(metaTools(b.wantL, b.wantD, q))], ["var(--text-3)", outChars]].filter(([, c]) => c);
  };
  listTokens = (level) => sum(partsAt(level), ([, c]) => c) / CLAUDE_CHARS_PER_TOKEN;
  if ($("presetbars")) $("presetbars").outerHTML = bars("all", `Definitions of ${active ? PRESET_LABEL[active] ?? title(active) : "your selection"}`);
  $("steps").innerHTML = steps({ key: "all", quality: state.quality, tokensAt: listTokens, partsAt, label: "Definitions of every tool", height: 110 });
  $("mlegend").innerHTML = parts.filter(([, , c]) => c).map(([name, hue, c]) => `<span><i style="background:${hue}"></i>${name} ~${short(c / CLAUDE_CHARS_PER_TOKEN)}</span>`).join("");
  if (live) {
    const partOf = (n, key, i) => (live.defs.get(n)?.[key] ?? 0) - byName.get(n).sizes.max[i] + byName.get(n).sizes[levelOf(n)][i];
    const desc = sum(listed, (n) => partOf(n, "desc", 0)), input = sum(listed, (n) => partOf(n, "input", 1));
    $("split").innerHTML = `<span>Descriptions</span><b>${fmt(desc)}</b><span>Input schemas</span><b>${fmt(input)}</b>
      ${state.outs ? `<span>Output schemas</span><b>${fmt(outChars)}</b>` : ""}
      <span>Names and annotations</span><b>${fmt(defChars - desc - input)}</b>
      ${meta.length ? `<span>${b.wantD.size ? `On demand tools (${meta.length})` : "describe-tool"}</span><b>${fmt(metaChars)}</b>` : ""}
      <span>Characters in the list</span><b>${fmt(chars)}</b>`;
    $("costnote").textContent = `Sizes are from ${state.origin}. Tokens are characters divided by ${CLAUDE_CHARS_PER_TOKEN} for Claude and ${GPT_CHARS_PER_TOKEN} for ChatGPT. Listing all ${tools.length} tools takes ${both(total)}. For one tool's estimate, click its name in the list.`
      + (state.outs ? ` Output schemas are ${both(outChars)} of this. Some clients do not pass them to the model.` : "");
  } else {
    $("split").innerHTML = "";
    $("costnote").textContent = inApp ? "Counted from descriptions and input schemas only, so the real cost is higher."
      : state.loaded ? `Server not reachable at ${state.origin}. Counted from descriptions and input schemas only, so the real cost is higher.` : `Loading tool definitions from ${state.origin}.`;
  }

  // What the model sees
  const stateName = { L: "listed", D: "on demand", O: "off" };
  $("sees").innerHTML = `<div class="got">
      <div class="l"><b>${b.wantL.size + meta.length}</b><span>in its tool list</span></div>
      <div class="d"><b>${b.wantD.size}</b><span>found by search</span></div>
      <div class="o"><b>${off}</b><span>not available</span></div></div>
    ${meta.length ? `<div class="metas">${b.wantD.size ? "Searches with" : "Reads full definitions with"} ${meta.map((n) => `<span class="mt">${n}</span>`).join("")}</div>` : ""}
    <div class="waffle">${Object.entries(manifest.modules).map(([m, subs]) => `<div class="wrow"><span class="wname" title="${title(m)}">${title(m)}</span><span class="wcells">${Object.values(subs).flat().map((n) =>
      `<button class="wc ${eff(n)}" style="--hue:${HUES[m] ?? "var(--brand)"}" data-detail="${n}" data-m="${m}" aria-label="${n}: ${stateName[eff(n)]}"></button>`).join("")}</span></div>`).join("")}</div>
    <div class="wkey"><span><i class="wc L"></i>Listed</span><span><i class="wc D"></i>On demand</span><span><i class="wc O"></i>Off</span><span style="margin-left:auto">Each square is a tool</span></div>`;
  $("sees").querySelectorAll("[data-detail]").forEach((el) => el.onclick = () => { state.detail = el.dataset.detail; state.fullDesc = false; render(); });
  // Hover card for a square; its row stays bright and the others fade.
  const tip = $("wtip"), waffle = $("sees").querySelector(".waffle");
  const showTip = (el) => {
    if (!matchMedia("(hover: hover)").matches) return;
    const n = el.dataset.detail, t = byName.get(n), e = eff(n), m = el.dataset.m;
    const why = blocked(t) ? (state.readonly ? "Off: read-only tools only" : "Off: no destructive tools") : { L: "In the model's tool list", D: "Found through search when needed", O: "Not available in this URL" }[e];
    tip.style.setProperty("--hue", HUES[m] ?? "var(--brand)");
    tip.innerHTML = `<div class="wt-head"><i class="wt-dot"></i><span class="wt-mod">${title(m)}</span><span class="wt-st ${e}">${{ L: "Listed", D: "On demand", O: "Off" }[e]}</span></div>
      <div class="wt-name">${n}</div>
      <div class="wt-sum">${esc(t.summary)}</div>
      <div class="wt-foot"><span>${icon(t.tier)}${TIER_LABEL[t.tier]}</span><span>~${short(toolChars(n) / CLAUDE_CHARS_PER_TOKEN)} tokens</span></div>
      <div class="wt-why">${why}</div>`;
    placeTip(tip, el);
    waffle.classList.add("hovering"); el.closest(".wrow").classList.add("hot");
  };
  const hideTip = () => { tip.hidden = true; waffle.classList.remove("hovering"); waffle.querySelectorAll(".hot").forEach((r) => r.classList.remove("hot")); };
  $("sees").querySelectorAll(".waffle .wc").forEach((el) => { el.onmouseenter = el.onfocus = () => showTip(el); el.onmouseleave = el.onblur = hideTip; });
  hideTip();
  const d = presetSets.default;
  const add = [...b.wantL].filter((n) => !d.named.has(n)).length, rem = [...d.named].filter((n) => !b.wantL.has(n)).length;
  const reach = b.wantL.size + b.wantD.size;
  $("diff").textContent = add || rem ? `Against the default: ${add} more listed, ${rem} fewer. ${reach} of ${tools.length} tools reachable.` : `Same listed tools as the default. ${reach} of ${tools.length} tools reachable.`;

  // Install
  const local = state.server === "local";
  const key = local || state.auth === "key";
  const byUrl = local && state.run === "url";
  if (!byUrl && state.launch === "headers") state.launch = "flags";
  const install = { url, surface: state.server, auth: state.auth, run: state.run, credentials: state.launch, version: manifest.version };
  const LOOK = {
    cursor: { glyph: "&#10148;", hue: "#4f6bed", act: "Add to Cursor" },
    vscode: { glyph: "&lt;/&gt;", hue: "#0e9f8e", act: "Add to VS Code" },
    "claude-code": { glyph: "&gt;_", hue: "#e8770c" },
    "claude-desktop": { glyph: "&#9673;", hue: "#d97757", act: "Download extension" },
    chatgpt: { glyph: "&#10022;", hue: "#10a37f" },
    codex: { glyph: "&#8984;", hue: "#111827" },
    gemini: { glyph: "&#10023;", hue: "#4285f4" },
    other: { glyph: "{ }", hue: "#8b5cf6" },
  };
  // Steps and snippets come from the package; the page adds the tile look.
  const clients = Object.fromEntries(installClients(install)
    .map((c) => [c.id, { ...c, ...LOOK[c.id] }]));
  if (!clients[state.client]) state.client = "cursor";
  $("tabs").innerHTML = Object.entries(clients).map(([k, c]) => `<button class="tile" role="tab" data-c="${k}" aria-selected="${state.client === k}"><span class="glyph" style="--hue:${c.hue}">${c.glyph}</span><b>${c.label}</b><small>${c.how}</small></button>`).join("");
  document.querySelectorAll("[data-c]").forEach((el) => el.onclick = () => { state.client = el.dataset.c; render(); });
  const c = clients[state.client];
  $("howtitle").textContent = c.label;
  $("howbody").innerHTML = `<ol class="steps">${c.steps.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`;
  $("launchrow").hidden = !local;
  $("runrow").hidden = !local;
  const serve = serveCommand(install);
  $("serverun").hidden = !serve;
  $("servecmd").textContent = serve ?? "";
  $("copyserve").onclick = (e) => copy(serve ?? "", e.target, "Copy");
  $("installlead").textContent = !local ? "Every option below uses the URL you built above."
    : byUrl ? "Start a local server once; clients connect to it by URL, with the tools you chose."
    : "Each client starts the package on your machine, with the tools you chose.";
  document.querySelectorAll("[data-run]").forEach((el) => { el.setAttribute("aria-pressed", String(el.dataset.run === state.run)); el.onclick = () => { state.run = el.dataset.run; render(); }; });
  document.querySelectorAll("[data-launch]").forEach((el) => { el.hidden = el.dataset.launch === "headers" && !byUrl; el.setAttribute("aria-pressed", String(el.dataset.launch === state.launch)); el.onclick = () => { state.launch = el.dataset.launch; render(); }; });
  $("snippet").textContent = c.code; $("snippet").hidden = !c.code;
  $("useacts").hidden = !c.code;
  $("useacts").innerHTML = (c.link ? `<a class="btn primary" style="display:inline-flex;align-items:center;text-decoration:none" href="${esc(c.link)}">${c.act}</a>` : "") + `<button class="btn" id="copysnip">Copy</button>`;
  $("copysnip").onclick = (e) => copy(c.code, e.target, "Copy");
  $("usenote").textContent = c.note ?? "";
  $("durl").textContent = !local && b.isDefault ? "Default tools: the URL needs no selection." : "";
  // The selection as query parameters or headers, for clients that cannot change the URL.
  $("reqforms").hidden = inApp || (local && !byUrl);
  const forms = requestForms(manifest, path), bare = state.origin + "/mcp";
  $("reqbody").innerHTML = !forms ? `<div class="note">The default needs no selection: use ${esc(bare)} as it is.</div>`
    : `<div class="note">Use ${esc(bare)} and pass the selection as query parameters:</div><pre>${esc(bare + forms.query)}</pre>
      <div class="note">or as headers:</div><pre>${esc(Object.entries(forms.headers).map(([k, v]) => `${k}: ${v}`).join("\n"))}</pre>
      <div class="note">Headers can only narrow a selection the URL already makes. <a href="${GUIDE}#headers" target="_blank" rel="noopener">Query parameters and headers</a></div>`;
  document.querySelectorAll("[data-auth]").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.auth === state.auth)));
  $("auth").closest(".authrow").hidden = local;
  $("authnote").textContent = local ? "Find the API key, secret and cloud name in the Cloudinary Console, under API Keys."
    : key ? "Find the API key, secret and cloud name in the Cloudinary Console, under API Keys." : "The client opens a browser window to sign in. Nothing to copy.";

  // Summary and the open or closed builder
  $("builder").hidden = !state.custom;
  $("summary").innerHTML = `<div class="stat l"><b>${b.wantL.size}</b><span>tools listed</span></div>
    <div class="stat d"><b>${b.wantD.size}</b><span>on demand</span></div>
    <div class="stat"><b>${off}</b><span>off</span></div>
    <div class="stat"><b>~${fmt(tokens(chars / CLAUDE_CHARS_PER_TOKEN))}</b><span>tokens in Claude</span></div>
    <span class="sp"></span><button class="btn ${state.custom ? "" : "primary"}" id="customize">${state.custom ? "Hide customization" : "Customize tools"}</button>`;
  $("customize").onclick = () => { state.custom = !state.custom; render(); if (state.custom) $("builder").scrollIntoView({ behavior: "smooth", block: "start" }); };
  $("facts").innerHTML = `<span>v${esc(manifest.version)}</span><span><b>${tools.length}</b> tools</span><span><b>${Object.keys(manifest.modules).length}</b> modules</span><span>${state.server === "local" ? "Runs on your machine with your API key" : "Sign in with your Cloudinary account or an API key"}</span>`;

  // Catalog
  const stName = { L: "listed", D: "on demand", O: "off" };
  $("toolslead").textContent = `All ${tools.length} tools, by module. Click a tool for its description and schema. Struck-through tools are off in this URL.`;
  $("catalog").innerHTML = Object.entries(manifest.modules).map(([m, subs]) => { const names = Object.values(subs).flat(), info = MODULES[m] ?? { text: "", icon: "" };
    return `<div class="crow" style="--hue:${HUES[m] ?? "var(--brand)"}"><div class="cname"><span class="icon"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">${info.icon}</svg></span><div><b>${title(m)}</b><small>${names.length} tools</small></div></div>
      <div class="ctools">${names.map((n) => `<button class="tchip ${eff(n)}" data-detail="${n}" title="${esc(byName.get(n).summary)} (${stName[eff(n)]})"><i class="dot ${eff(n).toLowerCase()}"></i>${n}</button>`).join("")}</div></div>`; }).join("");
  $("catalog").querySelectorAll("[data-detail]").forEach((el) => el.onclick = () => { state.detail = el.dataset.detail; state.fullDesc = false; render(); });

  $("readonly").checked = state.readonly; $("nodestr").checked = state.noDestructive; $("nodestr").disabled = state.readonly;
  $("outs").checked = state.outs;
  const own = [...b.wantL, ...b.wantD].filter((n) => state.qualities[n]);
  $("qualitynote").innerHTML = `<b>${levelName(state.quality)}.</b> ${qualityNote(state.quality)}${listed.length ? "" : " No tool is listed, so this is what the model gets when it asks for a tool."}`
    + (own.length ? ` <b>${own.length === 1 ? `${own[0]} has its` : `${own.length} tools have their`} own level.</b> <button class="link act" id="resetlevels">Reset</button>` : "");
  if ($("resetlevels")) $("resetlevels").onclick = () => { state.qualities = {}; render(); };
  const plain = baseLevel(state.quality), descriptionCost = sum(listed.filter((n) => !state.qualities[n]?.level), (n) => byName.get(n).sizes[qualityOf(plain, true)][0] - byName.get(n).sizes[plain][0]);
  $("description").checked = plain === "max" || hasDescription(state.quality); $("description").disabled = plain === "max";
  $("descriptionlabel").textContent = "Complete tool descriptions" + (descriptionCost > 0 ? ` (~${fmt(tokens(descriptionCost / CLAUDE_CHARS_PER_TOKEN))} tokens)` : "");
  // The usual numbers, and the one a pasted URL asks for.
  const inline = state.inline === true ? DEFAULT_INLINE_SCHEMAS : state.inline;
  const counts = [...new Set([1, DEFAULT_INLINE_SCHEMAS, ...(typeof inline === "number" ? [inline] : [])])].sort((x, y) => x - y);
  $("inline").innerHTML = [false, ...counts, "all"].map((v) => `<button class="o" data-inline="${v}" aria-pressed="${inline === v}" ${b.wantD.size === 0 ? "disabled" : ""}>${v === false ? "None" : v === "all" ? "All" : v}</button>`).join("");
  document.querySelectorAll("[data-inline]").forEach((el) => el.onclick = () => { const v = el.dataset.inline; state.inline = v === "false" ? false : v === "all" ? v : +v; render(); document.querySelector(`[data-inline="${v}"]`).focus(); });
  $("public").checked = state.public; $("publicrow").hidden = state.server !== "hosted";
  document.querySelectorAll("[data-level]").forEach((el) => { el.setAttribute("aria-pressed", String(+el.dataset.level === state.level)); el.disabled = b.wantD.size === 0; });
  document.querySelectorAll("[data-format]").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.format === state.format)));
}

function copy(text, button, label) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => copyByCommand(text));
  else copyByCommand(text);
  button.textContent = "Copied";
  setTimeout(() => { button.textContent = label; }, 1200);
}

$("q").oninput = (e) => { state.q = e.target.value; render(); $("q").focus(); };
$("readonly").onchange = (e) => { state.readonly = e.target.checked; render(); };
$("nodestr").onchange = (e) => { state.noDestructive = e.target.checked; render(); };
document.querySelectorAll("[data-level]").forEach((el) => el.onclick = () => { state.level = +el.dataset.level; render(); });
document.querySelectorAll("[data-format]").forEach((el) => el.onclick = () => { state.format = el.dataset.format; render(); });
$("roicon").innerHTML = icon("read"); $("ndicon").innerHTML = icon("nodestr");
$("connectrail").onclick = () => $("install").scrollIntoView({ behavior: "smooth" });
document.querySelectorAll("[data-auth]").forEach((el) => el.onclick = () => { state.auth = el.dataset.auth; render(); });
$("description").onchange = (e) => { setQuality("all", qualityOf(baseLevel(state.quality), e.target.checked)); };
$("outs").onchange = (e) => { state.outs = e.target.checked; render(); };
$("public").onchange = (e) => { state.public = e.target.checked; render(); };

// Copies where the clipboard API is refused, as in some sandboxed frames.
function copyByCommand(text) {
  const area = Object.assign(document.createElement("textarea"), { value: text });
  area.style.cssText = "position:fixed;opacity:0";
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
}

// The builder opens itself when the state is not a preset.
function syncCustom() {
  const b0 = build();
  state.custom = state.open.size > 0 || !presetNames.some((p) => sameSet(presetSets[p].named, b0.wantL) && sameSet(presetSets[p].dynamic, b0.wantD)) || state.readonly || state.noDestructive;
}

// Sets the server and the tools from the configure-mcp result.
function applyConfig(c) {
  if (!c || !Array.isArray(c.listed) || !Array.isArray(c.onDemand)) return;
  state.server = c.surface === "local" ? "local" : "hosted";
  state.run = c.run === "url" ? "url" : "stdio";
  try { state.origin = new URL(c.url).origin; } catch { state.origin = "http://localhost:2718"; }
  for (const n of allNames) state.st.set(n, c.listed.includes(n) ? "L" : c.onDemand.includes(n) ? "D" : "O");
  const features = Array.isArray(c.features) ? c.features : [], served = [...c.listed, ...c.onDemand].filter((n) => byName.has(n));
  const levels = qualityByModule(manifest, served, Object.fromEntries(served.map((n) => [n, { level: c.quality ?? "max", ...c.qualities?.[n] }])));
  Object.assign(state, {
    readonly: false, noDestructive: false, quality: levels.quality ?? "max", qualities: ownLevels(levels),
    level: [1, 2, 3].includes(c.level) ? c.level : 2,
    format: ["json", "csv", "auto"].includes(c.format) ? c.format : "json",
    inline: c.inlineSchemas ?? false, outs: features.includes("output_schemas"), public: false,
  });
  syncCustom();
  render();
}

// Follows the chat client's theme.
function applyTheme(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
}

// Talks to the chat client: initialize, take the tool result, open links, report the height.
function connectHost() {
  let next = 1;
  const pending = new Map();
  const send = (method, params) => new Promise((ok, fail) => {
    const id = next++;
    pending.set(id, { ok, fail });
    parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
  });
  const notify = (method, params) => parent.postMessage({ jsonrpc: "2.0", method, ...(params ? { params } : {}) }, "*");
  // A tool the connection serves on demand is called through its executor.
  hostCall = (name, args) => {
    const how = window.__MCP_CALLS__ ? window.__MCP_CALLS__[name] : {};
    if (!how) return Promise.reject(new Error("not available"));
    return send("tools/call", how.via
      ? { name: how.via, arguments: { ...(how.single ? { action: "execute" } : {}), name, arguments: args } }
      : { name, arguments: args });
  };
  const receive = (m) => {
    if (m?.jsonrpc !== "2.0") return;
    if (m.id != null && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.fail(m.error); else p.ok(m.result);
    } else if (m.method === "ui/notifications/tool-result") applyConfig(m.params?.structuredContent);
    else if (m.method === "ui/notifications/host-context-changed") applyTheme(m.params?.theme);
  };
  addEventListener("message", (e) => { if (e.source === parent) receive(e.data); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || a.getAttribute("href").startsWith("#")) return;
    e.preventDefault();
    send("ui/open-link", { url: a.href }).catch(() => { /* the host refused the link */ });
  }, true);
  new ResizeObserver(() => notify("ui/notifications/size-changed", { height: document.documentElement.scrollHeight })).observe(document.body);
  // Opened by the router: the host is initialized already; take what it sent so far.
  const routed = window.__MCP_ROUTED__;
  if (routed) {
    const kept = routed.messages ?? [];
    routed.messages = null;
    applyTheme(routed.init?.hostContext?.theme);
    kept.forEach(receive);
    return;
  }
  send("ui/initialize", { protocolVersion: "2026-01-26", appInfo: { name: "Cloudinary MCP configuration", version: manifest.version }, appCapabilities: {} })
    .then((r) => { applyTheme(r?.hostContext?.theme); notify("ui/notifications/initialized"); })
    .catch(() => { /* no host answered */ });
}

// The theme: the system's, or the one chosen here; the choice is kept in this browser.
function setTheme(theme) {
  if (theme === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("builder-theme", theme); } catch { /* storage unavailable */ }
  document.querySelectorAll("[data-theme-set]").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.themeSet === theme)));
}
document.querySelectorAll("[data-theme-set]").forEach((el) => el.onclick = () => setTheme(el.dataset.themeSet));
let savedTheme = "system";
try { savedTheme = localStorage.getItem("builder-theme") ?? "system"; } catch { /* storage unavailable */ }
setTheme(["light", "dark"].includes(savedTheme) ? savedTheme : "system");

// Parts that do not change: apps, skills, versions and the hosted reference.
const apps = manifest.apps ?? [], skills = manifest.skills ?? [];
$("appslist").innerHTML = apps.map((a) => `<div class="app">${APP_PREVIEW[a.app] ?? ""}<div class="bd"><h3>${esc(a.name)}</h3><p>${esc(a.description)}.</p>
  <div class="opens">Opens with ${a.tools.map((t) => `<button data-detail="${esc(t)}">${esc(t)}</button>`).join("")}</div></div></div>`).join("");
$("appslist").querySelectorAll("[data-detail]").forEach((el) => el.onclick = () => { state.detail = el.dataset.detail; state.fullDesc = false; render(); });
$("skillslist").innerHTML = skills.map((s, i) => {
  const body = `<span class="ico" style="--c:${SKILL_HUES[i % SKILL_HUES.length]}">${esc(s.title[0] ?? "")}</span><b>${esc(s.title)}${s.version ? `<small>v${esc(s.version)}</small>` : ""}</b>
    <p>${esc(s.summary)}</p><code>${esc(s.name)} &middot; ${s.files} file${s.files === 1 ? "" : "s"}</code>`;
  return s.url ? `<a class="skill" href="${esc(s.url)}" target="_blank" rel="noopener">${body}</a>` : `<div class="skill">${body}</div>`;
}).join("");
$("appsgroup").hidden = !apps.length;
$("skillsgroup").hidden = !skills.length;
$("extras").hidden = !apps.length && !skills.length;
$("versions").textContent = `@cloudinary/mcp v${manifest.version}${config.serviceVersion ? ` · Service v${config.serviceVersion}` : ""}`;
$("reference").hidden = config.surface !== "hosted";

// A path in the address bar's hash opens the builder on that selection; "open=a,b" expands rows.
const [hashPath, hashOpen] = decodeURIComponent(location.hash.slice(1)).split("&open=");
try { load(hashPath.startsWith("/mcp") ? hashPath : "/mcp"); } catch (e) { load("/mcp"); state.error = e.message; }
(hashOpen ?? "").split(",").filter(Boolean).forEach((k) => state.open.add(k));
syncCustom();
render();
if (inApp) connectHost();
else loadLive().catch(() => {}).then(() => { state.loaded = true; render(); });
// Escape closes the tool details; the arrows step through the tools shown.
document.addEventListener("keydown", (e) => {
  if (!state.detail || (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !(e.target.type === "range" && e.key === "Escape"))) return;
  const at = visibleTools.indexOf(state.detail), to = e.key === "ArrowDown" ? visibleTools[at + 1] : e.key === "ArrowUp" && at > 0 ? visibleTools[at - 1] : null;
  if (e.key === "Escape") { state.detail = null; render(); }
  else if (at >= 0 && to) { e.preventDefault(); state.detail = to; state.fullDesc = false; render(); }
});

// Levels: a mouse sets one on press and drag, a finger on tap or sideways drag, the keyboard through the range input.
const stepsOf = (e) => { const el = e.target.closest?.("[data-steps]"); return el && !("off" in el.dataset) ? el : null; };
const findSteps = ({ key, bars }) => document.querySelector(`[data-steps="${key}"]${bars ? "[data-bars]" : ":not([data-bars])"}`);
// Whether all the tools of a key keep their complete description, so a new level keeps it too.
const isWhole = (key) => key === "all" ? hasDescription(state.quality) : toolsOf(key).every((n) => hasDescription(levelOf(n)));
let drag = null;
// The levels of one tool with their cost, next to its bars.
function levelTip(el) {
  if (!el || !("bars" in el.dataset) || !matchMedia("(hover: hover)").matches) return;
  const key = el.dataset.steps, names = toolsOf(key), cost = costOf(key), quality = qualityOn(key), own = names.some((n) => state.qualities[n]);
  $("wtip").innerHTML = `<div class="wt-why" style="margin:0 0 4px">${key === "all" ? "Every tool" : key.includes(":") ? `${names.length} tool${names.length === 1 ? "" : "s"}${quality ? "" : ", different levels"}` : own ? "Its own level" : "Same as every tool"}</div><div class="lv-rows">${[...LEVELS].reverse().map((q) =>
    `<span class="${quality && q === baseLevel(quality) ? "on" : ""}">${levelName(q)}<b>~${short(cost(q))}</b></span>`).join("")}</div>`;
  placeTip($("wtip"), el);
}
function pickLevel(level) {
  const now = qualityOn(drag.key);
  if (now && baseLevel(now) === level) return;
  setQuality(drag.key, qualityOf(level, drag.whole));
  const el = findSteps(drag);
  el?.querySelector("input").focus({ preventScroll: true });
  levelTip(el);
}
const pickAt = (x) => pickLevel(LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.floor((x - drag.left) / drag.width * LEVELS.length)))]);
document.addEventListener("pointerdown", (e) => {
  const el = stepsOf(e);
  if (!el || e.button !== 0) return;
  const { left, width } = el.getBoundingClientRect(), mouse = e.pointerType === "mouse";
  drag = { key: el.dataset.steps, bars: "bars" in el.dataset, whole: isWhole(el.dataset.steps), left, width, x: e.clientX, moving: mouse };
  if (mouse) { e.preventDefault(); pickAt(e.clientX); }
});
addEventListener("pointermove", (e) => {
  if (!drag) return;
  drag.moving ||= Math.abs(e.clientX - drag.x) > 6;
  if (drag.moving) pickAt(e.clientX);
});
addEventListener("pointerup", (e) => { if (drag) pickAt(e.clientX); drag = null; });
addEventListener("pointercancel", () => { drag = null; });
document.addEventListener("input", (e) => {
  const el = e.target.type === "range" && stepsOf(e);
  if (!el) return;
  drag = { key: el.dataset.steps, bars: "bars" in el.dataset, whole: isWhole(el.dataset.steps) };
  pickLevel(LEVELS[+e.target.value]);
  drag = null;
});
document.addEventListener("pointerover", (e) => { if (!drag) levelTip(stepsOf(e)); });
document.addEventListener("pointerout", (e) => { if (!drag && stepsOf(e)?.dataset.bars !== undefined) $("wtip").hidden = true; });
// The order of the cards depends on how many fit in a row.
window.addEventListener("resize", () => { if (getComputedStyle($("tree")).gridTemplateColumns.split(" ").length !== state.columns) render(); });
window.builder = { state, build, load, render, pathOf, md, live: () => live };
