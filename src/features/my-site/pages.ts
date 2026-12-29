// Google only: a table of the site's pages, and one of searches where its pages compete with each other.

import { MIN_IMPRESSIONS, MIN_SHARE, type CompetingPage, type CompetingSearch } from "../../core/competing-pages";
import type { PageFigures } from "../../core/site-period";
import { $, button, h } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt } from "../../ui/format";
import { createTable, keywordColumn, numberColumn } from "../../ui/table";
import { setupBrandFilter } from "./brand";
import { PERFORMANCE_HEADINGS, performanceColumns, performanceValues, shortAddress, showPosition } from "./figures";
import { changeText, type Comparison } from "./filters";

export interface SitePage extends PageFigures {
  change: number | null;
  recent: number;
}

export interface PagesReport {
  kind: "pages";
  pages: SitePage[];
  comparison: Comparison | null;
}

export interface CompetingReport {
  kind: "competing";
  searches: CompetingSearch[];
}

let pages: SitePage[] = [];
let competing: CompetingSearch[] = [];
let site = "";
let openPage = (_site: string, _page: string) => {};

const pageTable = createTable<SitePage>({
  section: "sitePages",
  filter: "sitePagesFilter",
  count: "sitePagesCount",
  noun: "pages",
  noMatches: "No pages match this filter.",
  rows: () => pages,
  text: (r) => r.page,
  sortedBy: "Impressions",
  columns: [
    {
      label: "Page",
      className: "col-kw",
      sortBy: (r) => r.page,
      firstDir: 1,
      cell: (r) => button({ className: "kw", textContent: shortAddress(r.page), title: `Show the searches for ${r.page}` }, () => openPage(site, r.page)),
    },
    ...performanceColumns<SitePage>(),
  ],
});

const pageShare = ({ page, share, position, clicks }: CompetingPage) =>
  h(
    "li",
    {},
    h("strong", { textContent: `${Math.round(share * 100)}%` }),
    h("span", { className: "competing-page", textContent: shortAddress(page), title: page }),
    h("span", { className: "muted small", textContent: `position ${showPosition(position)}, ${fmtInt.format(clicks)} ${clicks === 1 ? "click" : "clicks"}` }),
  );

const brand = setupBrandFilter("competingBrandFilter", "competingBrand", () => competingTable.render());

const competingTable = createTable<CompetingSearch>({
  section: "siteCompeting",
  filter: "competingFilter",
  count: "competingCount",
  noun: "searches",
  noMatches: "No searches match these filters.",
  rows: () => competing,
  text: (r) => r.query,
  where: (r) => brand.passes(r.query),
  sortedBy: "Impressions",
  columns: [
    keywordColumn("Search", (r) => r.query),
    numberColumn("Impressions", (r) => r.impressions, fmtInt.format),
    numberColumn("Clicks", (r) => r.clicks, fmtInt.format),
    { label: "Share of impressions", className: "col-pages", cell: (r) => h("ul", { className: "competing-pages" }, ...r.pages.map(pageShare)) },
  ],
});

export function showPages(report: PagesReport, from: string): void {
  site = from;
  pages = report.pages;
  $("sitePagesChange").textContent = changeText(report.comparison);
  pageTable.render();
}

export function showCompeting(report: CompetingReport, from: string): void {
  competing = report.searches;
  brand.load(from);
  competingTable.render();
}

/** `open` shows the searches for one page. */
export function initPages(open: (site: string, page: string) => void): void {
  openPage = open;
  $("competingAbout").textContent = `Searches where two or more of your pages each had at least ${MIN_SHARE * 100}% of the impressions, and ${MIN_IMPRESSIONS} or more. These are worth checking, not always a problem: two pages can suit one search, above all for your own name. If they do the same job, consider combining them.`;
  $("sitePagesExport").addEventListener("click", () => downloadCsv("google-site-pages", ["page", ...PERFORMANCE_HEADINGS], pageTable.visible().map((r) => [r.page, ...performanceValues(r)])));
  $("competingExport").addEventListener("click", () =>
    downloadCsv(
      "google-competing-pages",
      ["search", "search_impressions", "page", "share_pct", "impressions", "clicks", "avg_position"],
      competingTable.visible().flatMap((r) => r.pages.map((p) => [r.query, r.impressions, p.page, Math.round(p.share * 100), p.impressions, p.clicks, Number(p.position.toFixed(2))])),
    ),
  );
}
