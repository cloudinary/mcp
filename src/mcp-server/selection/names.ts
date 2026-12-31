/*
 * Name matching shared by the selection syntax and the catalog.
 */

// Keys that prefix an item in the selection syntax.
export const KEYS = ["m_", "t_", "op_", "x_", "fl_", "f_", "q_"];

// Splits "key_value" into its key and value.
export const KEY_PATTERN = /^(op|fl|m|t|x|f|q)_(.+)$/i;

// Plain word that removes every tool that is not read-only.
export const READONLY_WORD = "readonly";

// Returns a name in the form used for comparison: "listTags", "list_tags" and "list-tags" as "listtags".
export function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/[-_]/g, "");
}

// Removes the prefix a client puts before a tool name, as in "mcp__cld__search_assets".
export function withoutClientPrefix(name: string): string {
  return name.replace(/^.*__/s, "");
}

// Finds the tool a name stands for, in any style and with a client's prefix.
export function matchTool(given: string, tools: Iterable<string>): string | undefined {
  const keys = [given, withoutClientPrefix(given)].map(nameKey);
  return [...tools].find((tool) => keys.includes(nameKey(tool)));
}

// Writes text as words joined with "-": "searchFolders" and "search folders" as "search-folders".
export function wordsOf(text: string): string {
  return text.replace(/([a-z\d])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

// True when a search term is the name, in any style, or its words are in the name or in one of the groups.
export function matchesName(term: string, name: string, groups: string[]): boolean {
  const given = withoutClientPrefix(term), words = wordsOf(given);
  return words !== "" && (nameKey(given) === nameKey(name) || [name, ...groups].some((known) => wordsOf(known).includes(words)));
}

// Tiers an exclude can name.
export const TIERS = ["write", "destructive"];

// Prefix that excludes the item it precedes, the short form of "x_".
export const EXCLUDE_SIGN = "-";

// True when a group name would be read as a prefixed item or a reserved word.
export function isReservedName(name: string): boolean {
  const text = name.trim().toLowerCase();
  return [READONLY_WORD, ...TIERS].includes(nameKey(name))
    || text.startsWith(EXCLUDE_SIGN)
    || KEYS.some((key) => text.replace(/-/g, "_").startsWith(key));
}
