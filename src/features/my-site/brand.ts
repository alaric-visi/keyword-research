// The brand filter above a table of searches: all of them, only the brand's, or everything else.

import { brandFromSite, brandTest } from "../../core/site-opportunities";
import { $ } from "../../ui/dom";

/** Brand words for each site, so a visitor's changes last while the page is open. */
const wordsFor = new Map<string, string>();

export function setupBrandFilter(menuId: string, wordsId: string, changed: () => void) {
  const menu = $<HTMLSelectElement>(menuId);
  const words = $<HTMLInputElement>(wordsId);
  let site = "";
  let isBrand = brandTest("");

  const update = () => {
    wordsFor.set(site, words.value);
    isBrand = brandTest(words.value);
    changed();
  };
  menu.addEventListener("input", update);
  words.addEventListener("input", update);

  return {
    load(from: string): void {
      site = from;
      words.value = wordsFor.get(site) ?? brandFromSite(site);
      isBrand = brandTest(words.value);
    },
    passes: (query: string) => !menu.value || isBrand(query) === (menu.value === "only"),
  };
}
