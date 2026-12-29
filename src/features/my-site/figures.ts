// How My site's tables show figures.

import { h } from "../../ui/dom";
import { fmtInt, fmtPct } from "../../ui/format";
import { numberColumn, type Column } from "../../ui/table";

export const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;
export const showPosition = (position: number) => (position ? position.toFixed(1) : "—");
/** An address without the parts every page shares. */
export const shortAddress = (address: string) => address.replace(/^https?:\/\/|^sc-domain:/, "").replace(/^([^/]+)\/$/, "$1");

interface Changing {
  impressions: number;
  clicks: number;
  ctr: number;
  position: number;
  change: number | null;
  recent: number;
}

const isNew = (r: Changing) => r.change === null && r.recent > 0;

function showChange(r: Changing): HTMLElement | string {
  if (isNew(r)) return h("span", { className: "up", textContent: "New" });
  if (r.change === null) return "—";
  return h("span", { className: r.change > 0 ? "up" : r.change < 0 ? "down" : "", textContent: fmtPct(r.change) });
}

export const performanceColumns = <T extends Changing>(): Column<T>[] => [
  numberColumn("Impressions", (r) => r.impressions, fmtInt.format),
  numberColumn("Clicks", (r) => r.clicks, fmtInt.format),
  numberColumn("CTR", (r) => r.ctr, percent),
  // Lower is better, so the best positions come first. 0 means it wasn't shown, so it has none.
  numberColumn("Avg position", (r) => r.position || null, showPosition, { title: "Average position when shown", firstDir: 1 }),
  { label: "Change", className: "num", sortBy: (r) => (isNew(r) ? Infinity : r.change), cell: showChange },
];

export const PERFORMANCE_HEADINGS = ["impressions", "clicks", "ctr_pct", "avg_position", "change_pct"];
export const performanceValues = (r: Changing) => [
  r.impressions,
  r.clicks,
  Number((r.ctr * 100).toFixed(2)),
  r.position ? Number(r.position.toFixed(2)) : null,
  isNew(r) ? "new" : r.change === null ? null : Math.round(r.change * 100),
];
