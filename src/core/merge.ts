/**
 * Combines this tab's copy of a list with one another tab has saved since. `base` is the
 * list as this tab last read or wrote it, as text for each id, which shows what this tab
 * has added, changed or removed. Where both changed the same item, this tab's wins.
 * Items this tab already has are updated in place, because the page may be holding them.
 */
export function mergeLists<T extends object>(base: Map<string, string>, ours: Map<string, T>, theirs: Map<string, T>, toText: (item: T) => string): Map<string, T> {
  const isChanged = (id: string, item: T) => toText(item) !== base.get(id);
  const merged = new Map<string, T>();
  for (const [id, item] of theirs) {
    const mine = ours.get(id);
    if (mine) merged.set(id, isChanged(id, mine) ? mine : Object.assign(mine, item));
    else if (!base.has(id)) merged.set(id, item); // Otherwise this tab removed it.
  }
  for (const [id, mine] of ours) if (!theirs.has(id) && isChanged(id, mine)) merged.set(id, mine);
  return merged;
}
