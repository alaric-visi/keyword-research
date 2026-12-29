// The table of searches a site appears for.

import type { SiteQuery } from "../../core/site-opportunities";
import { $ } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { createTable, keywordColumn } from "../../ui/table";
import { getCountry } from "../country";
import { setupTickedActions } from "../ticked-actions";
import { PERFORMANCE_HEADINGS, performanceColumns, performanceValues } from "./figures";
import { initFilters, isShown, loadFilters, type Comparison } from "./filters";

export interface SearchesReport {
  kind: "searches";
  searches: SiteQuery[];
  comparison: Comparison | null;
}

let rows: SiteQuery[] = [];
/** The site or page the rows are about. */
let subject = "";
let engine = "";

const table = createTable<SiteQuery>({
  section: "siteResults",
  filter: "siteFilter",
  count: "siteCount",
  noun: "searches",
  noMatches: "No searches match these filters.",
  rows: () => rows,
  text: (r) => r.query,
  where: isShown,
  sortedBy: "Impressions",
  tieBreak: (a, b) => b.impressions - a.impressions,
  onTick: () => {
    updateActions();
    // Google's rules: figures from Search Console go to other services only when the visitor chooses to send them.
    $("siteShareNote").hidden = engine !== "Google" || !table.ticked().length;
  },
  columns: [keywordColumn("Search", (r) => r.query), ...performanceColumns<SiteQuery>()],
});

const updateActions = setupTickedActions({
  volumes: "siteSend",
  add: "siteAdd",
  noun: "searches",
  ticked: () => table.ticked().map((r) => r.query),
  country: getCountry,
});

/** Ticks are kept when `isMore`, because the rows on screen are still there. */
export function showSearches(report: SearchesReport, from: { site: string; subject: string; engine: string }, isMore: boolean): void {
  rows = report.searches;
  ({ subject, engine } = from);
  if (!isMore) table.untickAll();
  loadFilters(rows, from.site, report.comparison, isMore);
  table.render();
}

export function initSearches(): void {
  initFilters(table.render);
  $("siteExport").addEventListener("click", () =>
    downloadCsv(`${engine.toLowerCase()}-site-searches`, ["site", "search", ...PERFORMANCE_HEADINGS], table.visible().map((r) => [subject, r.query, ...performanceValues(r)])),
  );
}
