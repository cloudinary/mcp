/*
 * Name matching shared by the selection syntax and the catalog.
 */

// Keys that prefix an item in the selection syntax.
export const KEYS = ["m_", "t_", "op_", "x_", "fl_", "f_", "q_"];

// Splits "key_value" into its key and value.
export const KEY_PATTERN = /^(op|fl|m|t|x|f|q)_(.+)$/i;

// Plain word that removes every tool that is not read-only.
export const READONLY_WORD = "readonly";

// Returns a name in the form used for comparison: lower case, "_" as "-".
export function normalize(name: string): string {
  return name.trim().toLowerCase().replace(/_/g, "-");
}

// Returns the name of a tool or group in the form used for comparison: "listTags" and "list_tags" as "listtags".
export function nameKey(name: string): string {
  return normalize(name).replace(/-/g, "");
}

// Tiers an exclude can name.
export const TIERS = ["write", "destructive"];

// Prefix that excludes the item it precedes, the short form of "x_".
export const EXCLUDE_SIGN = "-";

// True when a group name would be read as a prefixed item or a reserved word.
export function isReservedName(name: string): boolean {
  const normalized = normalize(name);
  return normalized === READONLY_WORD
    || TIERS.includes(normalized)
    || normalized.startsWith(EXCLUDE_SIGN)
    || KEYS.some((key) => normalized.startsWith(normalize(key)));
}
