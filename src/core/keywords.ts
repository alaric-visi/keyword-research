export const normalise = (s: string) => s.trim().replace(/\s+/g, " ");

export const rowId = (keyword: string, country: string) => `${country}:${keyword.trim().toLowerCase()}`;

/** Splits typed or pasted text into unique keywords, keeping the first spelling of each. */
export function parseKeywords(raw: string): string[] {
  const unique = new Map<string, string>();
  for (const part of raw.split(/[,\r\n]/)) {
    const kw = normalise(part);
    if (kw && !unique.has(kw.toLowerCase())) unique.set(kw.toLowerCase(), kw);
  }
  return [...unique.values()];
}

/** "1 keyword", "3 keywords". */
export const plural = (n: number, one: string, many = `${one}s`, shown = String(n)) => `${shown} ${Math.abs(n) === 1 ? one : many}`;

/** "volume, CPC and trend". */
export const inWords = (names: string[], joiner: "and" | "or" = "and") => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`);

export const quoteList = (words: string[]) => words.map((w) => `“${w}”`).join(", ");

/** Tells the visitor which keywords a mode left out, or "" when it used them all. */
export function skippedNote(all: string[], limit: number): string {
  const skipped = all.slice(limit);
  if (!skipped.length) return "";
  return `This mode takes ${limit === 1 ? "one topic" : `up to ${limit} keywords`} at a time, so ${quoteList(skipped)} ${skipped.length === 1 ? "wasn't" : "weren't"} searched.`;
}

/** Ticked items in the order shown on screen, then any hidden by the current filter. */
export function selectedInOrder<T>(visible: T[], all: Iterable<T>, isSelected: (item: T) => boolean): T[] {
  return [...new Set([...visible, ...all])].filter(isSelected);
}
