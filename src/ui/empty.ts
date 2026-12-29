// The picture beside each tab's title before its first search: a few cards like the ones its results use.
// The figures in them are made up, and the picture says so.

import { smoothPath } from "../core/curve";
import { $, h, svg } from "./dom";

interface Picture {
  title: string;
  /** Up to three lines, as heights from 0 to 100. */
  lines?: number[][];
  rows?: [name: string, value: string][];
  stats: [label: string, value: string, note: string][];
}

const PICTURES: Record<string, Picture> = {
  empty: {
    title: "Interest in solar panels",
    lines: [[34, 40, 58, 72, 66, 48, 44, 60, 86, 92, 74, 80]],
    stats: [["Monthly searches", "27,100", "solar panels"], ["Cost per click", "$4.20", "what an ad costs"]],
  },
  ideasEmpty: {
    title: "sourdough starter…",
    rows: [["how to feed a sourdough starter", "Google"], ["sourdough starter without a scale", "YouTube"], ["sourdough starter smells of vinegar", "DuckDuckGo"], ["rye sourdough starter", "Bing"]],
    stats: [["Ideas found", "148", "from one keyword"], ["In several sources", "32", "worth a look first"]],
  },
  trendsEmpty: {
    title: "Three topics, month by month",
    lines: [[20, 26, 30, 42, 46, 58, 64, 72, 82, 94], [66, 58, 62, 54, 56, 48, 50, 44, 46, 40], [38, 52, 30, 24, 40, 56, 34, 22, 36, 60]],
    stats: [["Year on year", "+24%", "electric bikes"], ["Usually busiest", "June", "and quietest in January"]],
  },
  questionsEmpty: {
    title: "Questions people search for",
    rows: [["how long does decaf keep", "How"], ["why is my espresso sour", "Why"], ["which grinder for pour over", "Which"], ["can you freeze coffee beans", "Can"]],
    stats: [["Questions found", "64", "about coffee"], ["Asked on forums", "19", "still being discussed"]],
  },
  siteEmpty: {
    title: "Just off the first page",
    rows: [["garden room cost", "11.2"], ["small garden rooms", "12.4"], ["insulated garden office", "13.8"], ["garden room planning", "14.1"]],
    stats: [["Clicks", "1,284", "in 28 days"], ["Average position", "9.6", "across your searches"]],
  },
  planEmpty: {
    title: "What to work on first",
    rows: [["heat pump installers", "79"], ["ev charger installation", "73"], ["best home battery", "68"], ["solar panel grants", "63"]],
    stats: [["Topics", "42", "from 318 keywords"], ["Priority", "79", "out of 100"]],
  },
};

const [WIDTH, HEIGHT] = [360, 150];

function chart(lines: number[][]): SVGElement {
  const paths = lines.map((values) => smoothPath(values.map((v, i) => ({ x: (i / (values.length - 1)) * WIDTH, y: HEIGHT - (v / 100) * HEIGHT }))));
  return svg(
    "svg",
    { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: "art-chart" },
    ...[0, 1, 2, 3].map((i) => svg("line", { x1: 0, x2: WIDTH, y1: (i / 3) * HEIGHT, y2: (i / 3) * HEIGHT, class: "grid" })),
    ...(paths.length === 1 ? [svg("path", { d: `${paths[0]}L${WIDTH},${HEIGHT}L0,${HEIGHT}Z`, class: "strip-area" })] : []),
    ...paths.map((d, i) => svg("path", { d, class: `line line-${i + 1}` })),
  );
}

function draw({ title, lines, rows = [], stats }: Picture): HTMLElement {
  return h(
    "div",
    { className: "empty-art", ariaHidden: "true" },
    h("span", { className: "art-example", textContent: "Example" }),
    h(
      "div",
      { className: "art-cards" },
      h(
        "div",
        { className: "art-card art-main" },
        h("span", { className: "art-title", textContent: title }),
        lines && chart(lines),
        ...rows.map(([name, value]) => h("div", { className: "art-row" }, h("span", { textContent: name }), h("span", { className: "art-value", textContent: value }))),
      ),
      ...stats.map(([label, value, note]) => h("div", { className: "art-card art-stat" }, label, h("strong", { textContent: value }), note)),
    ),
  );
}

export function initEmptyScreens(): void {
  for (const [id, picture] of Object.entries(PICTURES)) $(id).append(draw(picture));
}
