// The demand strip: how interest in one keyword rises and falls over time.

import { smoothPath } from "../core/curve";
import { $, h, svg, type Child } from "./dom";
import { fmtInt } from "./format";
import { addReadout } from "./readout";

export interface StripPoint {
  label: string;
  value: number;
  /** Written on the time axis under this point where there is room, e.g. a year. */
  mark?: string;
}

export interface Strip {
  points: StripPoint[];
  /** What is counted, e.g. "views". */
  unit: string;
  /** What one point covers, e.g. "month". */
  period: string;
}

const TOP = 30;
const AXIS = 40;
/** Room the start and latest readings need on the axis. */
const MARK_CLEARANCE = 175;

export interface StripOptions {
  height?: number;
}

export interface StripView {
  show(strip: Strip, ...about: Child[]): void;
  /** Says why there is no strip, or that one is on its way. */
  showMessage(message: string, loading?: boolean): void;
}

const anchorAt = (x: number, width: number) => (x < 110 ? "start" : x > width - 110 ? "end" : "middle");

function draw(plot: HTMLElement, height: number, { points, unit, period }: Strip): void {
  const width = Math.max(280, Math.round(plot.clientWidth));
  const base = TOP + height;
  const values = points.map((p) => p.value);
  const max = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  const last = points.length - 1;
  const at = points.map((p, i) => ({ x: (i / last) * width, y: base - (p.value / max) * (height - 14) }));
  const reading = (i: number) => `${points[i].label} · ${fmtInt.format(points[i].value)}`;

  const chart = svg("svg", {
    viewBox: `0 0 ${width} ${base + AXIS}`,
    role: "img",
    "aria-label": `${unit} per ${period}. Starts at ${reading(0)}, peaks at ${reading(peak)}, latest ${reading(last)}.`,
  });
  const line = smoothPath(at);
  chart.append(
    ...[0, 1 / 3, 2 / 3].map((up) => svg("line", { x1: 0, x2: width, y1: base - up * height, y2: base - up * height, class: "grid" })),
    svg("path", { d: `${line}L${width},${base}L0,${base}Z`, class: "strip-area" }),
    svg("path", { d: line, class: "strip-line" }),
  );

  const axisY = base + 4;
  const peakX = at[peak].x;
  chart.append(
    svg("line", { x1: peakX, x2: peakX, y1: TOP - 8, y2: at[peak].y, class: "strip-axis" }),
    ...[0, peak, last].map((i) => svg("circle", { cx: at[i].x, cy: at[i].y, r: 4, class: "strip-dot" })),
    svg("text", { x: peakX, y: 14, "text-anchor": anchorAt(peakX, width) }, `Peak ${reading(peak)}`),
    svg("text", { x: 0, y: axisY + 20 }, reading(0)),
    svg("text", { x: width, y: axisY + 20, "text-anchor": "end" }, reading(last)),
    ...points.flatMap(({ mark }, i) => {
      if (!mark || at[i].x < MARK_CLEARANCE || at[i].x > width - MARK_CLEARANCE) return [];
      const { x } = at[i];
      return [svg("line", { x1: x, x2: x, y1: axisY - 3, y2: axisY + 3, class: "strip-axis" }), svg("text", { x, y: axisY + 20, "text-anchor": "middle" }, mark)];
    }),
  );
  plot.replaceChildren(chart);
  addReadout(plot, chart, { top: TOP, bottom: base, points: at, text: (i) => [h("strong", { textContent: fmtInt.format(points[i].value) }), ` ${unit} · ${points[i].label}`] });
}

function figuresTable({ points, unit, period }: Strip): HTMLElement {
  const heading = (textContent: string) => h("th", { scope: "col", textContent });
  return h(
    "table",
    {},
    h("thead", {}, h("tr", {}, heading(period), heading(unit))),
    h("tbody", {}, ...[...points].reverse().map((p) => h("tr", {}, h("td", { textContent: p.label }), h("td", { textContent: fmtInt.format(p.value) })))),
  );
}

/** Builds a strip inside the empty <figure> with this id. */
export function createStrip(id: string, { height = 170 }: StripOptions = {}): StripView {
  const caption = h("figcaption", { className: "strip-caption" });
  const plot = h("div", { className: "strip-plot" });
  const figures = h("div", { className: "strip-table-scroll", tabIndex: 0, role: "region", ariaLabel: "Figures behind the strip" });
  const table = h("details", { className: "strip-table", hidden: true }, h("summary", { textContent: "Show these figures as a table" }), figures);
  $(id).append(caption, plot, table);

  let shown: Strip | null = null;
  let width = 0;
  const redraw = (strip: Strip) => {
    width = plot.clientWidth; // 0 while its tab is hidden, so it's drawn again once there is a width to fit.
    draw(plot, height, strip);
  };
  new ResizeObserver(() => {
    if (shown && plot.clientWidth && plot.clientWidth !== width) redraw(shown);
  }).observe(plot);

  const view: StripView = {
    show(strip, ...about) {
      if (strip.points.length < 2) return view.showMessage("There aren't enough figures yet to show change over time.");
      shown = strip;
      caption.replaceChildren(...(about as (Node | string)[]));
      figures.replaceChildren(figuresTable(strip));
      table.hidden = false;
      redraw(strip);
    },
    showMessage(message, loading = false) {
      shown = null;
      caption.replaceChildren();
      table.hidden = true;
      table.open = false;
      plot.replaceChildren(h("p", { className: `strip-message${loading ? " loading" : ""}`, textContent: message }));
    },
  };
  return view;
}
