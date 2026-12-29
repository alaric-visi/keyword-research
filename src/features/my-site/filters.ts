// Choosing which of a site's searches to show: opportunities, movers and brand.

import { VIEWS, viewTests, type SiteQuery, type SiteView } from "../../core/site-opportunities";
import { chip } from "../../ui/choice";
import { $ } from "../../ui/dom";
import { fmtInt } from "../../ui/format";
import { setupBrandFilter } from "./brand";

const LABEL: Record<SiteView, string> = { all: "All", reach: "Within reach", clicks: "Few clicks", rising: "Rising", falling: "Falling" };

/** What the change figures compare, e.g. "the last 28 days" with "the 28 before". */
export interface Comparison {
  latest: string;
  earlier: string;
  /** Anything the visitor should know before relying on it. */
  caveat?: string;
}

const about = (view: SiteView, comparison: Comparison | null) => {
  const { latest, earlier } = comparison ?? { latest: "", earlier: "" };
  return {
    all: "",
    reach: "Positions 4 to 20: a better page could move these to the top.",
    clicks: "On page one and seen as often as most, but clicked less than half as much as your other page-one searches. The title or description may need work.",
    rising: `At least 20% more impressions in ${latest} than ${earlier}, or new.`,
    falling: `At least 20% fewer impressions in ${latest} than ${earlier}.`,
  }[view];
};

export const changeText = (comparison: Comparison | null) => (comparison ? `Change compares impressions in ${comparison.latest} with ${comparison.earlier}. ${comparison.caveat ?? ""}`.trim() : "There aren't enough earlier figures to show how things have changed.");

let queries: SiteQuery[] = [];
let tests = viewTests([]);
let view: SiteView = "all";
let comparison: Comparison | null = null;
let changed = () => {};

const brand = setupBrandFilter("siteBrandFilter", "siteBrand", () => {
  render();
  changed();
});

export const isShown = (q: SiteQuery) => tests[view](q) && brand.passes(q.query);

function render(): void {
  const views = $("siteViews");
  const hadFocus = views.contains(document.activeElement);
  const shown = queries.filter((q) => brand.passes(q.query));
  views.replaceChildren(
    ...VIEWS.map((v) =>
      chip(`${LABEL[v]} (${fmtInt.format(shown.filter(tests[v]).length)})`, v === view, () => choose(v), { disabled: !comparison && (v === "rising" || v === "falling") }),
    ),
  );
  if (hadFocus) views.querySelector<HTMLElement>(".on")?.focus();
  $("siteViewAbout").textContent = about(view, comparison);
}

function choose(next: SiteView): void {
  view = next;
  render();
  changed();
}

/** Takes another set of searches, or the same with more added. */
export function loadFilters(from: SiteQuery[], site: string, compared: Comparison | null, isMore: boolean): void {
  queries = from;
  tests = viewTests(queries);
  comparison = compared;
  if (!isMore) view = "all";
  brand.load(site);
  $("siteChangeAbout").textContent = changeText(comparison);
  render();
}

export const initFilters = (onChange: () => void) => void (changed = onChange);
