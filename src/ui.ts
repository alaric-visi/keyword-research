// Small DOM, formatting and export helpers shared by every tab.

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { dataset?: Record<string, string> } = {},
  ...children: (Node | string | null | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { dataset, ...rest } = props;
  Object.assign(el, rest);
  if (dataset) Object.assign(el.dataset, dataset);
  for (const c of children) if (c) el.append(c);
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
  ...children: (Node | string | null | false)[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) if (c) el.append(c);
  return el;
}

export const fmtInt = new Intl.NumberFormat("en-US");
export const fmtCompact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const fmtMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const fmtDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
export const fmtMonth = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export const fmtPct = (fraction: number) => `${fraction > 0 ? "+" : ""}${Math.round(fraction * 100)}%`;

/** Decodes HTML entities (Stack Exchange titles come back encoded). */
export function decodeEntities(s: string): string {
  return new DOMParser().parseFromString(s, "text/html").documentElement.textContent ?? s;
}

/** Strips tags from an HTML snippet (Wikipedia search snippets). */
export const stripTags = (s: string) => decodeEntities(s.replace(/<[^>]*>/g, ""));

/** Runs fn over items with at most `limit` in flight; results keep input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

export function csvCell(v: string | number | boolean | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // Stop spreadsheets treating text as formulas.
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadCsv(name: string, header: string[], data: (string | number | boolean | null | undefined)[][]): void {
  const text = [header, ...data].map((row) => row.map(csvCell).join(",")).join("\n");
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `${name}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Makes `th[data-<attr>]` headers sortable by click and keyboard. */
export function makeSortable(root: ParentNode, attr: string, onSort: (key: string) => void): void {
  root.querySelectorAll<HTMLTableCellElement>(`th[data-${attr}]`).forEach((th) => {
    th.tabIndex = 0;
    const activate = () => onSort(th.dataset[attr]!);
    th.addEventListener("click", activate);
    th.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });
  });
}

export function markSorted(root: ParentNode, attr: string, key: string, dir: 1 | -1): void {
  root.querySelectorAll<HTMLTableCellElement>(`th[data-${attr}]`).forEach((th) => {
    const active = th.dataset[attr] === key;
    th.classList.toggle("sorted", active);
    th.setAttribute("aria-sort", active ? (dir === 1 ? "ascending" : "descending") : "none");
  });
}

/** Shared context each tab gets from main.ts. */
export interface TabContext {
  setStatus(msg: string, kind?: "info" | "ok" | "error"): void;
  setBusy(b: boolean): void;
  isBusy(): boolean;
  getBingKey(): string | null;
  /** Opens the key panel on the Bing card and explains why. Returns false when no key is saved. */
  requireBingKey(): boolean;
  /** Looks the keywords up on seodata.dev and shows them on the Volumes tab. */
  sendToVolumes(keywords: string[], country: string): void;
}
