// Up to three lines on one axis, with a legend, names at the line ends and a tooltip.

import { axisTicks } from "../core/compare";
import type { Point } from "../core/curve";
import { h, svg } from "./dom";
import { fmtCompact, fmtInt } from "./format";
import { addReadout } from "./readout";

/** Colours belong to a topic's place in the search, so they stay put when another topic has no data. */
export const MAX_LINES = 3;

export interface Line {
  name: string;
  /** 1 to 3: which of the line colours it uses. */
  colour: number;
  values: (number | null)[];
}

export interface LineChart {
  lines: Line[];
  /** One label for each value, e.g. "Mar 2025". */
  labels: string[];
  /** Written on the time axis under a value, or undefined. */
  marks: (string | undefined)[];
  /** Added after each figure, e.g. "%". */
  suffix: string;
  about: string;
}

const HEIGHT = 300;
const TOP = 12;
const AXIS = 30;
const LEFT = 52;
/** Room for names at the ends of the lines, on screens wide enough for it. */
const NAMES = 150;
const NAME_GAP = 16;
const LONGEST_NAME = 19;

const shorten = (name: string) => (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1)}…` : name);
export const lineKey = (colour: number) => h("span", { className: `line-key line-${colour}`, ariaHidden: "true" });

/** Breaks the line where a month has no record. */
const pathThrough = (points: (Point | null)[]) =>
  points.map((p, i) => (p ? `${points[i - 1] ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}` : "")).join("");

export function drawLines(box: HTMLElement, { lines, labels, marks, suffix, about }: LineChart): void {
  const width = Math.max(280, Math.round(box.clientWidth));
  const right = width - (width > 700 ? NAMES : 8);
  const base = TOP + HEIGHT;
  const ticks = axisTicks(Math.max(...lines.flatMap((l) => l.values.map((v) => v ?? 0))));
  const top = ticks[ticks.length - 1];
  const x = (i: number) => LEFT + (i / Math.max(1, labels.length - 1)) * (right - LEFT);
  const y = (value: number) => base - (value / top) * HEIGHT;
  const show = (value: number) => `${fmtInt.format(Math.round(value))}${suffix}`;
  const paths = lines.map((l) => l.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) })));

  const chart = svg("svg", { viewBox: `0 0 ${width} ${base + AXIS}`, role: "img", "aria-label": about });
  for (const tick of ticks) {
    chart.append(
      svg("line", { x1: LEFT, x2: right, y1: y(tick), y2: y(tick), class: "grid" }),
      svg("text", { x: LEFT - 8, y: y(tick) + 4, "text-anchor": "end" }, `${top >= 10_000 ? fmtCompact.format(tick) : fmtInt.format(tick)}${suffix}`),
    );
  }
  marks.forEach((mark, i) => mark && chart.append(svg("text", { x: x(i), y: base + 22, "text-anchor": "middle" }, mark)));
  lines.forEach((line, n) => chart.append(svg("path", { d: pathThrough(paths[n]), class: `line line-${line.colour}` })));

  const ends = lines.flatMap((line, n) => {
    const last = [...paths[n]].reverse().find((p) => p);
    return last ? [{ line, last }] : [];
  });
  for (const { line, last } of ends) chart.append(svg("circle", { cx: last.x, cy: last.y, r: 4, class: `dot line-${line.colour}` }));
  // Names that would overlap are left to the legend.
  const heights = ends.map((e) => e.last.y).sort((a, b) => a - b);
  if (width > 700 && heights.every((at, i) => !i || at - heights[i - 1] >= NAME_GAP)) {
    for (const { line, last } of ends) chart.append(svg("text", { x: last.x + 10, y: last.y + 4, class: "line-name" }, shorten(line.name)));
  }
  box.replaceChildren(chart);

  addReadout(box, chart, {
    top: TOP,
    bottom: base,
    points: labels.map((_, i) => ({ x: x(i), y: Math.min(base, ...paths.flatMap((p) => p[i]?.y ?? [])) })),
    lines: paths.map((points, n) => ({ points, className: `line-${lines[n].colour}` })),
    text: (i) => [
      h("strong", { textContent: labels[i] }),
      ...lines.map(({ name, colour, values }) => {
        const value = values[i];
        return h("span", { className: "tip-line" }, lineKey(colour), h("span", { textContent: shorten(name) }), h("span", { textContent: value === null ? "no record" : show(value) }));
      }),
    ],
  });
}
