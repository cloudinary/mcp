/*
 * Name matching shared by the selection syntax and the catalog.
 */

// Keys that prefix an item in the selection syntax.
export const KEYS = ["m_", "t_", "op_", "x_", "fl_", "f_"];

// Splits "key_value" into its key and value.
export const KEY_PATTERN = /^(op|fl|m|t|x|f)_(.+)$/i;

// Plain word that removes every tool that is not read-only.
export const READONLY_WORD = "readonly";

// Returns a name in the form used for comparison: lower case, "_" as "-".
export function normalize(name: string): string {
  return name.trim().toLowerCase().replace(/_/g, "-");
}

// True when a group name would be read as a prefixed item or a reserved word.
export function isReservedName(name: string): boolean {
  const normalized = normalize(name);
  return normalized === READONLY_WORD
    || KEYS.some((key) => normalized.startsWith(normalize(key)));
}
