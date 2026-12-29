import { expect, it } from "vitest";
import { mergeLists } from "../../src/core/merge";

interface Item {
  id: string;
  n: number;
}
const list = (...items: [string, number][]) => new Map(items.map(([id, n]): [string, Item] => [id, { id, n }]));
const text = (item: Item) => JSON.stringify(item);
const merge = (base: Map<string, Item>, ours: Map<string, Item>, theirs: Map<string, Item>) => mergeLists(new Map([...base].map(([id, item]) => [id, text(item)])), ours, theirs, text);
const result = (merged: Map<string, Item>) => [...merged.values()].map(({ id, n }) => [id, n]);

const BASE = list(["a", 1], ["b", 1]);

it.each([
  ["additions from both", list(["a", 1], ["b", 1], ["ours", 5]), list(["a", 1], ["b", 1], ["theirs", 6]), [["a", 1], ["b", 1], ["theirs", 6], ["ours", 5]]],
  ["removals from both", list(["a", 1]), list(["b", 1]), []],
  ["changes to different items", list(["a", 2], ["b", 1]), list(["a", 1], ["b", 3]), [["a", 2], ["b", 3]]],
  ["this tab's change when both changed one", list(["a", 2], ["b", 1]), list(["a", 3], ["b", 1]), [["a", 2], ["b", 1]]],
  ["an item changed here but removed there", list(["a", 2], ["b", 1]), list(["b", 1]), [["b", 1], ["a", 2]]],
])("keeps %s", (_what, ours, theirs, expected) => expect(result(merge(BASE, ours, theirs))).toEqual(expected));

it("updates items in place, because the page may be holding them", () => {
  const ours = list(["a", 1], ["b", 1]);
  const held = ours.get("a");
  expect(merge(BASE, ours, list(["a", 9], ["b", 1])).get("a")).toBe(held);
  expect(held?.n).toBe(9);
});
