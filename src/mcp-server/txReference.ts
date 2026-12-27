/*
 * The transformation reference page, without its repeated SDK code examples.
 */

type Part = { tag?: string | undefined; lines: string[] };

const FENCE = "```";

// Splits a page into code blocks and single lines, or returns undefined when the code blocks are not well formed.
function splitPage(page: string): Part[] | undefined {
  const parts: Part[] = [];
  let open: Part | undefined;
  for (const line of page.split("\n")) {
    const tag = /^```([\w+#-]+)\s*$/.exec(line)?.[1]?.toLowerCase();
    if (open) {
      if (tag) return undefined;
      open.lines.push(line);
      if (line.startsWith(FENCE)) open = undefined;
      continue;
    }
    const part: Part = { tag, lines: [line] };
    parts.push(part);
    if (line.startsWith(FENCE)) open = part;
  }
  return open ? undefined : parts;
}

// Removes examples given in several languages, except in the requested one, and lists the languages found.
export function trimSdkCode(
  page: string,
  language?: string,
): { text: string; languages: string[] } {
  const parts = splitPage(page);
  if (!parts) return { text: page, languages: [] };
  const wanted = language?.trim().toLowerCase();
  const languages = new Set<string>();
  const lines: string[] = [];
  for (let i = 0; i < parts.length;) {
    // The same example in several languages is a run of tagged code blocks with only blank lines between them.
    let end = i;
    while (parts[end]?.tag || (end > i && parts[end]?.lines.join("").trim() === "")) end++;
    const run = parts.slice(i, end).filter((part) => part.tag);
    if (new Set(run.map((part) => part.tag)).size < 2) {
      lines.push(...parts[i]!.lines);
      i++;
      continue;
    }
    for (const { tag, lines: code } of run) {
      languages.add(tag!);
      if (tag === wanted) lines.push(...code, "");
    }
    i = end;
  }
  return { text: lines.join("\n"), languages: [...languages] };
}

// The text get-tx-reference returns for a page.
export function txReference(page: string, language?: string): string {
  const { text, languages } = trimSdkCode(page, language);
  const note = languages.length > 0
    ? `SDK code examples are included only for the requested language. Languages: ${languages.join(", ")}.\n\n`
    : "";
  return `# Cloudinary Transformation Rules Documentation\n\n${note}${text}`;
}
