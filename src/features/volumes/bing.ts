// Bing's weekly impressions: lookups, table and CSV.

import { bingFigures, type BingFigures } from "../../core/bing-figures";
import { countryName } from "../../core/countries";
import { isCancelled } from "../../core/http";
import { plural, quoteList, rowId } from "../../core/keywords";
import type { BingRow } from "../../core/research-list";
import { explainBingError, getKeywordStats } from "../../sources/bing";
import { sparkline } from "../../ui/sparkline";
import { $, h } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt, fmtPct, orDash } from "../../ui/format";
import { isBusy, setStatus } from "../../ui/status";
import { createTable, keywordColumn, muted, numberColumn } from "../../ui/table";
import { requireBingKey } from "../keys/panel";
import { notLookedUp, runBatch } from "./batch";
import { actionsColumn, countryTag } from "./cells";
import { hideHeadline, revealHeadline, showWeeklyHeadline } from "./headline";
import { bingRows, saveBingRows, severalCountries } from "../projects/lists";

type FiguredRow = BingRow & BingFigures;

let showCountry = false;
/** Id of the keyword shown at the top. */
let chosen = "";

function changeCell({ change }: FiguredRow): HTMLElement {
  if (change === null) return muted("—");
  const percent = Math.round(change * 100);
  return h("span", { className: percent > 0 ? "up" : percent < 0 ? "down" : "muted", textContent: fmtPct(percent / 100) });
}

function remove(row: FiguredRow): void {
  bingRows.delete(row.id);
  saveBingRows();
}

const table = createTable<FiguredRow>({
  section: "bingSection",
  filter: "bingFilter",
  count: "bingRowCount",
  noun: "keywords",
  noMatches: "No keywords match this filter.",
  rows: () => [...bingRows.values()].map((r) => ({ ...r, ...bingFigures(r.weeks) })),
  text: (r) => r.keyword,
  sortedBy: "Avg / week",
  rowClass: (r) => (r.id === chosen ? "is-chosen" : ""),
  columns: [
    keywordColumn("Keyword", (r) => r.keyword, (r) => showCountry && countryTag(r.country), { isPicked: (r) => r.id === chosen, pick }),
    numberColumn("Avg / week", (r) => r.average, showWhole, { title: "Average weekly impressions for this exact query" }),
    numberColumn("Broad / week", (r) => r.broadAverage, showWhole, { title: "Average weekly impressions for searches that contain this query" }),
    numberColumn("Latest week", (r) => r.latest, showWhole),
    { label: "4-week change", className: "num", title: "Last 4 weeks compared with the 4 weeks before", sortBy: (r) => r.change, cell: changeCell },
    { label: "Trend", className: "col-trend", cell: (r) => (r.weeks.length ? sparkline(r.weeks) : h("span", { className: "muted small", textContent: "No data" })) },
    actionsColumn(remove),
  ],
});

function showWhole(value: number): string {
  return fmtInt.format(Math.round(value));
}

function pick(row: FiguredRow): void {
  chosen = row.id;
  renderBingList();
  revealHeadline("bingSection");
}

function renderHeadline(row: BingRow): void {
  const { average, broadAverage, change } = bingFigures(row.weeks);
  showWeeklyHeadline(
    {
      ...row,
      figures: [
        { label: "Bing impressions a week", value: orDash(average, showWhole) },
        { label: "Broad impressions a week", value: orDash(broadAverage, showWhole) },
        { label: "4-week change", value: orDash(change, fmtPct) },
      ],
    },
    row.weeks,
    row.fetchedAt,
  );
}

/** The chosen keyword, or the busiest if none is chosen yet. */
function choose(): BingRow | undefined {
  const busiest = () => [...bingRows.values()].sort((a, b) => (bingFigures(b.weeks).average ?? -1) - (bingFigures(a.weeks).average ?? -1))[0];
  const row = bingRows.get(chosen) ?? busiest();
  chosen = row?.id ?? "";
  return row;
}

export function renderBingList(): void {
  const row = choose();
  $("searchedKeywords").hidden = true;
  if (!row) return hideHeadline();
  renderHeadline(row);
  showCountry = severalCountries(bingRows);
  table.render();
}

export async function runBingLookups(keywords: string[], country: string): Promise<void> {
  if (isBusy()) return;
  const key = requireBingKey();
  if (!key) return;
  const empty: string[] = [];
  const { done, failure } = await runBatch("Asking Bing about", keywords.map((keyword) => ({ keyword })), async ({ keyword }, signal) => {
    const { weeks, language } = await getKeywordStats(keyword, country, key, signal);
    const id = rowId(keyword, country);
    bingRows.set(id, { id, keyword, country, language, weeks, fetchedAt: new Date().toISOString() });
    if (!weeks.length) empty.push(keyword);
    saveBingRows();
  });

  if (done) {
    chosen = rowId(keywords[0], country);
    renderBingList();
  }
  const skipped = keywords.length - done;
  if (failure) setStatus(explainBingError(failure) + (skipped > 1 ? notLookedUp(skipped) : ""), isCancelled(failure) ? "info" : "error");
  else if (empty.length) setStatus(`Bing has no impression data for ${quoteList(empty)} in ${countryName(country)}.`);
  else setStatus(`Got Bing data for ${plural(done, "keyword")}.`, "ok");
}

const rounded = (value: number | null, places = 0) => (value === null ? null : Number(value.toFixed(places)));

export function initBingList(): void {
  $("bingExportBtn").addEventListener("click", () =>
    downloadCsv(
      "bing-keywords",
      ["keyword", "country", "language", "weeks", "avg_weekly_impressions", "avg_weekly_broad_impressions", "latest_week_impressions", "change_4w_pct"],
      table.visible().map((r) => [
        r.keyword, r.country, r.language, r.weeks.length, rounded(r.average), rounded(r.broadAverage), r.latest, r.change === null ? null : rounded(r.change * 100, 1),
      ]),
    ),
  );
  $("bingExportWeeksBtn").addEventListener("click", () =>
    downloadCsv(
      "bing-keywords-weekly",
      ["keyword", "country", "language", "week", "impressions", "broad_impressions"],
      table.visible().flatMap((r) => r.weeks.map((w) => [r.keyword, r.country, r.language, w.date, w.impressions, w.broadImpressions])),
    ),
  );
  $("bingClearBtn").addEventListener("click", () => {
    if (!confirm(`Remove all ${bingRows.size} Bing keywords from your list?`)) return;
    bingRows.clear();
    saveBingRows();
    setStatus("");
  });
}
