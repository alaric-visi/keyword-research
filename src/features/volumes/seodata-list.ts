// The seodata.dev research list: the chosen keyword, table and CSV.

import { rowId } from "../../core/keywords";
import { newRow, type Row } from "../../core/research-list";
import { currentProject, projectOpened } from "../../store/projects";
import type { KeywordResult } from "../../sources/seodata";
import { chip } from "../../ui/choice";
import { $, button, h } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtDate, fmtInt, fmtMoney, orDash } from "../../ui/format";
import { createTable, keywordColumn, muted, numberColumn } from "../../ui/table";
import { isBusy, setStatus } from "../../ui/status";
import { actionsColumn, countryTag } from "./cells";
import { hideHeadline, revealHeadline, showTopicHeadline } from "./headline";
import { rows, saveRows, severalCountries } from "../projects/lists";

/** Ids of the latest search. */
let searched: string[] = [];
/** Id of the keyword shown at the top. */
let chosen = "";
let showCountry = false;
let origin = "all";
let lookUp: (row: Row) => void;

function competitionLevel(c: number): { label: string; cls: string } {
  if (c < 0.34) return { label: "Low", cls: "low" };
  if (c < 0.67) return { label: "Medium", cls: "med" };
  return { label: "High", cls: "high" };
}

function competitionCell({ competition }: Row): HTMLElement {
  if (competition === null) return muted("—", "Look this keyword up to get its ad competition");
  const { label, cls } = competitionLevel(competition);
  const fill = h("span");
  fill.style.width = `${Math.max(4, Math.round(competition * 100))}%`;
  return h("span", { className: "comp", title: competition.toFixed(2) }, h("span", { className: `bar ${cls}` }, fill), h("span", { textContent: label }));
}

function originCell({ source, parents }: Row): HTMLElement {
  if (source === "seed") return h("span", { className: "tag seed", textContent: "Your keyword" });
  const [first, ...rest] = parents;
  return h("span", { className: "from", title: parents.join(", ") }, first, rest.length > 0 && muted(` +${rest.length}`));
}

function lookUpButton(row: Row): HTMLElement | null {
  if (row.expanded) return null;
  const title = "Get ad competition and more related keywords (uses 1 lookup)";
  return button({ className: "btn btn-xs", textContent: "Look up", title, disabled: isBusy(), dataset: { expand: "" } }, () => lookUp(row));
}

function remove(row: Row): void {
  rows.delete(row.id);
  searched = searched.filter((id) => id !== row.id);
  saveRows();
}

const minVolume = $<HTMLInputElement>("minVolume");
const table = createTable<Row>({
  section: "resultsSection",
  filter: "filter",
  count: "rowCount",
  noun: "keywords",
  noMatches: "No keywords match these filters.",
  rows: () => [...rows.values()],
  text: (r) => r.keyword,
  where: (r) => (origin === "all" || r.source === origin) && (r.volume ?? 0) >= (Number(minVolume.value) || 0),
  sortedBy: "Volume",
  tieBreak: (a, b) => (b.volume ?? -1) - (a.volume ?? -1),
  rowClass: (r) => `${r.source === "seed" ? "is-seed" : ""}${r.id === chosen ? " is-chosen" : ""}`,
  columns: [
    keywordColumn("Keyword", (r) => r.keyword, (r) => showCountry && countryTag(r.country), { isPicked: (r) => r.id === chosen, pick }),
    numberColumn("Volume", (r) => r.volume, fmtInt.format),
    numberColumn("CPC", (r) => r.cpc, fmtMoney.format),
    { label: "Ad competition", className: "col-comp", sortBy: (r) => r.competition, cell: competitionCell },
    { label: "Found from", className: "col-src", sortBy: (r) => (r.source === "seed" ? 0 : 1), firstDir: 1, cell: originCell },
    { label: "Data from", className: "col-date", title: "When seodata.dev collected these figures", cell: (r) => (r.cachedAt ? fmtDate.format(new Date(r.cachedAt)) : "—") },
    actionsColumn(remove, lookUpButton),
  ],
});

/** The chosen keyword, or the busiest of the visitor's own searches if none is chosen yet. */
function choose(): Row | undefined {
  const byVolume = [...rows.values()].sort((a, b) => Number(b.source === "seed") - Number(a.source === "seed") || (b.volume ?? -1) - (a.volume ?? -1));
  const row = rows.get(chosen) ?? byVolume[0];
  chosen = row?.id ?? "";
  return row;
}

function pick(row: Row): void {
  chosen = row.id;
  renderSeodataList();
  revealHeadline("resultsSection");
}

function renderHeadline(row: Row): void {
  const level = row.competition === null ? null : competitionLevel(row.competition);
  showTopicHeadline({
    ...row,
    figures: [
      { label: "Monthly searches", value: row.volume === null ? (row.noData ? "No data" : "Not looked up") : fmtInt.format(row.volume) },
      { label: "Cost per click", value: orDash(row.cpc, fmtMoney.format) },
      { label: "Ad competition", value: level ? `${level.label} · ${row.competition!.toFixed(2)}` : "Not looked up", cls: level?.cls },
    ],
  });
}

/** With several keywords in the latest search, one button each to switch between them. */
function renderSearched(): void {
  const found = searched.flatMap((id) => rows.get(id) ?? []);
  $("searchedKeywords").hidden = found.length < 2;
  $("searchedKeywords").replaceChildren(
    ...found.map((row) =>
      chip(row.keyword, row.id === chosen, () => {
        chosen = row.id;
        renderSeodataList();
        document.querySelector<HTMLElement>("#searchedKeywords .on")?.focus();
      }),
    ),
  );
}

export function renderSeodataList(): void {
  const row = choose();
  if (!row) return hideHeadline();
  renderHeadline(row);
  renderSearched();
  showCountry = severalCountries(rows);
  table.render();
}

export function setSearched(keywords: string[], country: string): void {
  searched = keywords.map((k) => rowId(k, country));
  chosen = searched[0];
  renderSeodataList();
}

/**
 * Folds one seodata.dev result, and the related keywords that came with it, into the
 * list. `requested` may be spelled differently from the keyword that comes back.
 */
export function addResult(result: KeywordResult, requested: string, country: string, asSeed: boolean): void {
  const { keyword, volume, cpc, competition, cachedAt } = result;
  const id = rowId(keyword, country);
  const requestedId = rowId(requested, country);
  const existing = rows.get(id) ?? rows.get(requestedId);
  if (requestedId !== id) rows.delete(requestedId);
  rows.set(id, {
    ...(existing ?? newRow(keyword, country)),
    id, keyword, volume, cpc, competition, cachedAt,
    source: asSeed || existing?.source === "seed" ? "seed" : "similar",
    expanded: true,
    noData: false,
  });

  for (const similar of result.similar) {
    const similarId = rowId(similar.keyword, country);
    const known = rows.get(similarId);
    if (!known) rows.set(similarId, { ...newRow(similar.keyword, country, "similar"), ...similar, parents: [keyword], cachedAt });
    else if (known.volume === null) Object.assign(known, { volume: similar.volume, cpc: similar.cpc, cachedAt, noData: false }); // Saves a lookup.
    else if (known.source === "similar" && !known.parents.includes(keyword)) known.parents.push(keyword);
  }
  saveRows();
}

/** Remembers that seodata.dev has nothing for a keyword on the list. */
export function markNoData(keyword: string, country: string): void {
  const row = rows.get(rowId(keyword, country));
  if (!row) return;
  row.noData = true;
  saveRows();
}

function exportCsv(): void {
  downloadCsv(
    "keywords",
    ["keyword", "country", "volume", "cpc", "ad_competition", "source", "related_to", "overlap", "data_date", "tags", "note"],
    table.visible().map((r) => [
      r.keyword, r.country, r.volume, r.cpc, r.competition, r.source === "seed" ? "yours" : "related", r.parents.join("; "), r.overlap, r.cachedAt?.slice(0, 10), r.tags.join("; "), r.note,
    ]),
  );
}

/** `onLookUp` runs when the visitor asks for a related keyword's own figures. */
export function initSeodataList(onLookUp: (row: Row) => void): void {
  lookUp = onLookUp;
  projectOpened.on(() => ([searched, chosen] = [[], ""]));
  minVolume.addEventListener("input", table.render);
  const origins = document.querySelectorAll<HTMLButtonElement>("#resultsSection .seg button");
  for (const btn of origins) {
    btn.addEventListener("click", () => {
      origin = btn.dataset.view!;
      for (const b of origins) {
        b.classList.toggle("on", b === btn);
        b.ariaPressed = String(b === btn);
      }
      table.render();
    });
  }
  $("exportBtn").addEventListener("click", exportCsv);
  $("clearBtn").addEventListener("click", () => {
    if (!confirm(`Remove all ${rows.size} keywords from “${currentProject().name}”, with their tags and notes?`)) return;
    rows.clear();
    searched = [];
    saveRows();
    setStatus("");
  });
}
