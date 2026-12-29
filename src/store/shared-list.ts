// A saved list that several browser tabs may have open at once. Each keeps a copy in
// memory, so saving takes in the other tabs' changes first instead of writing over them.

import { mergeLists } from "../core/merge";
import { loadList, local, readList, safeGet, safeSet } from "./storage";

export interface SharedList<T> {
  readonly items: Map<string, T>;
  /** Replaces what's in memory with what's saved. */
  load(): { skipped: number; backedUp: boolean };
  /** Takes in changes from other tabs. */
  pull(): void;
  /** Returns false when the browser wouldn't save it. */
  save(): boolean;
}

/** `key` is asked each time, because it may depend on the open project. */
export function createSharedList<T extends { id: string }>(key: () => string, read: (v: unknown) => T | null): SharedList<T> {
  const items = new Map<string, T>();
  /** The saved text as this tab last read or wrote it. */
  let known: string | null = null;

  const byId = (list: T[]) => new Map(list.map((item) => [item.id, item]));
  /** Reading it first puts the parts in the same order, wherever the item came from. */
  const toText = (item: T) => JSON.stringify(read(item));
  const replace = (list: Map<string, T>) => {
    items.clear();
    for (const [id, item] of list) items.set(id, item);
  };

  function pull(): void {
    const saved = safeGet(local, key());
    // Nothing saved isn't the same as an empty list: storage may be blocked, or was cleared.
    if (saved === null || saved === known) return;
    const base = new Map(readList(known, read).items.map((item) => [item.id, toText(item)]));
    replace(mergeLists(base, items, byId(loadList(key(), read).items), toText));
    known = safeGet(local, key());
  }

  return {
    items,
    load() {
      const { items: saved, ...result } = loadList(key(), read);
      replace(byId(saved));
      known = safeGet(local, key());
      return result;
    },
    pull,
    save() {
      pull();
      const text = JSON.stringify([...items.values()]);
      const ok = safeSet(local, key(), text);
      if (ok) known = text;
      return ok;
    },
  };
}
