// Browser storage can be missing, full or blocked (private windows, blocked
// site data), so every access is guarded and the app keeps working from memory.

export function safeGet(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(store: () => Storage, key: string, value: string | null): boolean {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export const local = () => window.localStorage;
export const session = () => window.sessionStorage;

function parse(raw: string | null): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The saved value, or undefined. Callers must check its shape. */
export const loadJSON = (key: string): unknown => parse(safeGet(local, key));

/** Returns false when the browser wouldn't save it. */
export const saveJSON = (key: string, value: unknown): boolean => safeSet(local, key, JSON.stringify(value));

/** Reads a list from saved text, leaving out entries `read` can't make sense of. */
export function readList<T>(raw: string | null, read: (v: unknown) => T | null): { items: T[]; skipped: number } {
  if (!raw) return { items: [], skipped: 0 };
  const saved = parse(raw);
  const list = Array.isArray(saved) ? saved : [saved];
  const items = list.map(read).filter((x): x is T => x !== null);
  return { items, skipped: list.length - items.length };
}

/**
 * Loads a saved list, leaving out entries `read` can't make sense of. If any
 * are left out, the original text is copied to "<key>.damaged" so that the next
 * save doesn't destroy it. `backedUp` is false when the browser had no room for that.
 */
export function loadList<T>(key: string, read: (v: unknown) => T | null): { items: T[]; skipped: number; backedUp: boolean } {
  const raw = safeGet(local, key);
  const { items, skipped } = readList(raw, read);
  const backedUp = !skipped || safeSet(local, `${key}.damaged`, raw);
  if (skipped && backedUp) saveJSON(key, items);
  return { items, skipped, backedUp };
}
