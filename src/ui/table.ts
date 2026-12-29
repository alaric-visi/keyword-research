// The results table every tab uses: sorting, a text filter, a row count and optional tick boxes.

import { selectedInOrder } from "../core/keywords";
import { $, button, h, type Child } from "./dom";
import { fmtInt, orDash } from "./format";

export interface Column<T> {
  label: string;
  /** Keeps the heading for screen readers only. */
  hideLabel?: boolean;
  className?: string;
  title?: string;
  /** Leave out for columns that can't be sorted. Null means "unknown" and always goes last. */
  sortBy?: (row: T) => string | number | null;
  /** Direction of the first click: 1 for A to Z or lowest first, -1 (the default) for highest first. */
  firstDir?: 1 | -1;
  cell: (row: T) => Child | Child[];
}

export interface TableOptions<T> {
  /** Ids of the section to put the table in, its filter box and its row count. */
  section: string;
  filter: string;
  count: string;
  columns: Column<T>[];
  /** Label of the column sorted by at the start. */
  sortedBy: string;
  rows: () => T[];
  /** The keyword a row is about, used by the filter and as the row's identity when ticked. */
  text: (row: T) => string;
  /** What the rows are called, e.g. "ideas". */
  noun: string;
  noMatches: string;
  /** Extra conditions besides the text filter. */
  where?: (row: T) => boolean;
  /** Order for rows the sorted column can't separate. */
  tieBreak?: (a: T, b: T) => number;
  rowClass?: (row: T) => string;
  /** Adds tick boxes, and runs whenever the ticked rows may have changed. */
  onTick?: () => void;
}

export interface Table<T> {
  render(): void;
  /** Rows that pass the filters, in the order shown, as of the last render. */
  visible(): T[];
  /** Ticked rows in the order shown, then any the filter hides. */
  ticked(): T[];
  untickAll(): void;
}

function compare(a: string | number | null, b: string | number | null, dir: 1 | -1): number | "unknown" {
  if (a === null || b === null) return a === b ? "unknown" : a === null ? 1 : -1;
  return (typeof a === "string" ? compareText(a, String(b)) : a - Number(b)) * dir;
}

/** Much quicker than localeCompare, which looks up the language's rules every time. */
const { compare: compareText } = new Intl.Collator();

/** How many rows to draw at a time. Drawing thousands makes sorting and filtering slow. */
const STEP = 500;

export function createTable<T>(options: TableOptions<T>): Table<T> {
  const { columns, rows, text, noun, onTick } = options;
  const filter = $<HTMLInputElement>(options.filter);
  const tickedIds = new Set<string>();
  let sorted = columns.find((c) => c.label === options.sortedBy)!;
  let dir = sorted.firstDir ?? -1;
  let limit = STEP;
  let shown: T[] = [];

  const idOf = (row: T) => text(row).toLowerCase();
  const isTicked = (row: T) => tickedIds.has(idOf(row));
  const tick = (id: string, on: boolean) => (on ? tickedIds.add(id) : tickedIds.delete(id));

  const tickAll = h("input", { type: "checkbox", ariaLabel: `Select all visible ${noun}` });
  const headings = columns.map((column) => {
    const label = column.hideLabel ? h("span", { className: "sr-only", textContent: column.label }) : column.label;
    const th = h("th", { className: column.className ?? "", title: column.title ?? "" }, label);
    if (!column.sortBy) return th;
    const sort = () => {
      dir = sorted === column ? (dir === 1 ? -1 : 1) : (column.firstDir ?? -1);
      sorted = column;
      limit = STEP;
      render();
    };
    th.tabIndex = 0;
    th.addEventListener("click", sort);
    th.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      sort();
    });
    return th;
  });
  const tbody = h("tbody");
  const head = h("tr", {}, onTick && h("th", { className: "col-check" }, tickAll), ...headings);
  $(options.section).querySelector(".table-wrap")!.append(h("table", { className: "results" }, h("thead", {}, head), tbody));

  function matching(): T[] {
    const query = filter.value.trim().toLowerCase();
    const { sortBy } = sorted;
    return rows()
      .filter((row) => (!query || idOf(row).includes(query)) && (options.where?.(row) ?? true))
      .sort((a, b) => {
        const order = compare(sortBy!(a), sortBy!(b), dir);
        return order === "unknown" ? 0 : order || (options.tieBreak?.(a, b) ?? 0);
      });
  }

  function updateTicks(): void {
    const count = shown.filter(isTicked).length;
    tickAll.checked = shown.length > 0 && count === shown.length;
    tickAll.indeterminate = count > 0 && count < shown.length;
    onTick?.();
  }

  function tableRow(row: T): HTMLTableRowElement {
    const box = onTick && h("input", { type: "checkbox", checked: isTicked(row), ariaLabel: `Select ${text(row)}`, dataset: { id: idOf(row) } });
    return h(
      "tr",
      { className: options.rowClass?.(row) ?? "" },
      box && h("td", { className: "col-check" }, box),
      ...columns.map(({ className = "", cell }) => h("td", { className }, ...[cell(row)].flat())),
    );
  }

  /** Adds the rows from `start` on, and a button for any still to come. */
  function drawFrom(start: number): void {
    tbody.append(...shown.slice(start, limit).map(tableRow));
    const left = shown.length - limit;
    if (left > 0) {
      const more = button({ className: "btn", textContent: `Show ${fmtInt.format(Math.min(STEP, left))} more of ${fmtInt.format(left)}` }, () => {
        row.remove();
        limit += STEP;
        const above = tbody.lastElementChild;
        drawFrom(limit - STEP);
        above?.nextElementSibling?.querySelector<HTMLElement>("input, button")?.focus(); // The button has gone, so move on to the new rows.
      });
      const row = h("tr", {}, h("td", { colSpan: head.cells.length, className: "center pad" }, more));
      tbody.append(row);
    }
  }

  function render(): void {
    shown = matching();
    tbody.replaceChildren();
    drawFrom(0);
    if (!shown.length) {
      tbody.append(h("tr", {}, h("td", { colSpan: head.cells.length, className: "muted center pad", textContent: options.noMatches })));
    }
    const total = rows().length;
    $(options.count).textContent = `${shown.length === total ? "" : `${fmtInt.format(shown.length)} of `}${fmtInt.format(total)} ${total === 1 ? noun.replace(/(ch)es$|s$/, "$1") : noun}`;
    columns.forEach((column, i) => {
      if (!column.sortBy) return;
      headings[i].classList.toggle("sorted", column === sorted);
      headings[i].ariaSort = column === sorted ? (dir === 1 ? "ascending" : "descending") : "none";
    });
    if (onTick) updateTicks();
  }

  filter.addEventListener("input", () => {
    limit = STEP;
    render();
  });
  tickAll.addEventListener("change", () => {
    for (const row of shown) tick(idOf(row), tickAll.checked);
    render();
  });
  tbody.addEventListener("change", (e) => {
    const box = e.target as HTMLInputElement;
    if (box.dataset.id === undefined) return;
    tick(box.dataset.id, box.checked);
    updateTicks();
  });

  return { render, visible: () => shown, ticked: () => selectedInOrder(shown, rows(), isTicked), untickAll: () => tickedIds.clear() };
}

interface Pick<T> {
  isPicked: (row: T) => boolean;
  pick: (row: T) => void;
}

/** The first column of every table. `extra` adds a tag or note after the keyword. `picking` makes each keyword a button. */
export function keywordColumn<T>(label: string, text: (row: T) => string, extra?: (row: T) => Child, picking?: Pick<T>): Column<T> {
  const name = (row: T) =>
    picking
      ? button({ className: "kw", textContent: text(row), ariaPressed: String(picking.isPicked(row)) }, () => picking.pick(row))
      : h("span", { className: "kw", textContent: text(row) });
  return {
    label,
    className: "col-kw",
    sortBy: text,
    firstDir: 1,
    cell: (row) => [name(row), extra?.(row)],
  };
}

export const muted = (text: string, title = "") => h("span", { className: "muted", textContent: text, title });

/** A right-aligned figure; an unknown one shows as a dash. */
export function numberColumn<T>(label: string, value: (row: T) => number | null, show: (v: number) => string, more: Partial<Column<T>> = {}): Column<T> {
  return { label, className: "num", sortBy: value, cell: (row) => orDash(value(row), show), ...more };
}
