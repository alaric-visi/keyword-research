// Some providers send HTML where the app wants plain text.

/** Decodes HTML entities (Stack Exchange titles come back encoded). */
export function decodeEntities(s: string): string {
  return new DOMParser().parseFromString(s, "text/html").documentElement.textContent ?? s;
}

/** Strips tags from an HTML snippet (Wikipedia search snippets). */
export const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ""));
