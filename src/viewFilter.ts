// The Mods view's Filter (the EDGE tools' rule for side bar views, the owner's word of 2026-12-20): it
// narrows the list in place and keeps the tree, matching exactly what was typed in a mod's name or a
// file's path, every typed word required, in any order. It never adds rows.

/** The typed words, lower case; none for an empty filter. */
export function filterWords(text: string): string[] {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Every word somewhere in the text, case ignored. */
export function hasAllWords(text: string, words: string[]): boolean {
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
}

/**
 * What of a mod the Filter keeps: everything when its name (or its page group's, or its file's name
 * under that group) holds every word; else the files whose path, read with those names, holds every
 * word ("codeware dll" finds Codeware's dll); undefined when nothing of it matches. No words: all.
 */
export function filterMod(names: string[], files: string[], words: string[]): { all: true } | { files: string[] } | undefined {
  if (!words.length) return { all: true };
  const name = names.join(" ");
  if (hasAllWords(name, words)) return { all: true };
  const kept = files.filter((f) => hasAllWords(`${name} ${f}`, words));
  return kept.length ? { files: kept } : undefined;
}
