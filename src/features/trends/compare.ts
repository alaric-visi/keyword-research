// Comparing up to three topics on one chart.

import { lineUp, shareOfPeak } from "../../core/compare";
import { quoteList, skippedNote } from "../../core/keywords";
import { mapLimit } from "../../core/map-limit";
import { seasonality, trendFigures } from "../../core/trend-figures";
import { getMonthlyViews, searchArticles, wikiLang, type MonthViews, type WikiArticle } from "../../sources/wikipedia";
import { chooseWithArrows, markChosen } from "../../ui/choice";
import { drawLines, lineKey, MAX_LINES } from "../../ui/compare-chart";
import { $, button, h, option } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt, fmtPct, monthLabel, orDash } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { busiestMonth } from "../../ui/season-chart";
import { busyChanged, isBusy, setFailure, setStatus, whileBusy } from "../../ui/status";
import { describeOverall, getOverallChange } from "../volumes/overall";

interface Topic {
  topic: string;
  /** Its place in the search, which decides its colour. */
  colour: number;
  articles: WikiArticle[];
  /** The chosen article, or null when none matched. */
  title: string | null;
  data: MonthViews[];
}

type OpenAlone = (articles: WikiArticle[], title: string, lang: string) => Promise<void>;

const plot = $("comparePlot");
const scaleButtons = document.querySelectorAll<HTMLButtonElement>("#compareScale button");

let topics: Topic[] = [];
let lang = "en";
let byPeak = false;
let openAlone: OpenAlone;

const averageOf = (t: Topic) => (t.data.length ? trendFigures(t.data).average : 0);

function draw(): void {
  const shown = topics.filter((t) => t.data.length);
  const { months, views } = lineUp(shown.map((t) => t.data));
  const labels = months.map(monthLabel);
  if (!shown.length || !plot.clientWidth) return;
  drawLines(plot, {
    lines: shown.map(({ topic, colour }, i) => ({ name: topic, colour, values: byPeak ? shareOfPeak(views[i]) : views[i] })),
    labels,
    marks: months.map((m) => (m.endsWith("-01") ? m.slice(0, 4) : undefined)),
    suffix: byPeak ? "%" : "",
    about: `Monthly Wikipedia views from ${labels[0]} to ${labels[labels.length - 1]} for ${quoteList(shown.map((t) => t.topic))}${byPeak ? ", as a percentage of each topic's own peak" : ""}. The figures are in the table below.`,
  });
}

const heading = (textContent: string, className = "") => h("th", { scope: "col", className, textContent });

function monthsTable(): HTMLTableElement {
  const shown = topics.filter((t) => t.data.length);
  const { months, views } = lineUp(shown.map((t) => t.data));
  const rows = months.map((m, i) => h("tr", {}, h("td", { textContent: monthLabel(m) }), ...views.map((v) => h("td", { textContent: orDash(v[i], fmtInt.format) }))));
  return h("table", {}, h("thead", {}, h("tr", {}, heading("month"), ...shown.map((t) => heading(t.topic)))), h("tbody", {}, ...rows.reverse()));
}

function articleMenu(t: Topic): HTMLElement | string {
  if (!t.title) return "No matching article";
  const menu = h("select", { className: "select-input", ariaLabel: `Article for ${t.topic}`, disabled: isBusy() }, ...t.articles.map(({ title }) => option(title)));
  menu.value = t.title;
  menu.addEventListener("change", () => void changeArticle(t, menu.value));
  return menu;
}

function topicRow(t: Topic): HTMLTableRowElement {
  const { title } = t;
  const change = t.data.length ? trendFigures(t.data).change : null;
  const alone = title && button({ className: "btn btn-xs", textContent: "See on its own", ariaLabel: `See ${t.topic} on its own`, disabled: isBusy() }, () => void openAlone(t.articles, title, lang));
  return h(
    "tr",
    {},
    h("td", { className: "col-kw" }, lineKey(t.colour), h("span", { className: "kw", textContent: t.topic })),
    h("td", {}, articleMenu(t)),
    h("td", { className: "num", textContent: t.data.length ? fmtInt.format(Math.round(averageOf(t))) : "—" }),
    h("td", { className: `num ${change === null ? "" : change >= 0 ? "up" : "down"}`, textContent: orDash(change, fmtPct) }),
    h("td", { textContent: t.data.length ? busiestMonth(seasonality(t.data)) : "—" }),
    h("td", { className: "col-act" }, alone),
  );
}

function renderTopics(): void {
  const head = h("tr", {}, heading("Topic"), heading("Wikipedia article"), heading("Views a month", "num"), heading("Year on year", "num"), heading("Usually busiest"), h("th", {}, h("span", { className: "sr-only", textContent: "Actions" })));
  $("compareTopics").replaceChildren(h("thead", {}, head), h("tbody", {}, ...topics.map(topicRow)));
}

function render(): void {
  const most = topics.reduce((best, t) => (averageOf(t) > averageOf(best) ? t : best));
  showHeadline("compareHeadline", topics.map((t) => t.topic).join(" vs "), [{ label: "Most views a month", value: most.data.length ? most.topic : "—" }]);
  $("compareLegend").replaceChildren(...topics.filter((t) => t.data.length).map((t) => h("li", {}, lineKey(t.colour), t.topic)));
  $("compareTable").querySelector(".strip-table-scroll")!.replaceChildren(monthsTable());
  markChosen(scaleButtons, (btn) => (btn.dataset.scale === "peak") === byPeak, "ariaChecked");
  renderTopics();
  draw();
}

async function changeArticle(t: Topic, title: string): Promise<void> {
  setStatus(`Loading views for “${title}”…`);
  try {
    t.data = await whileBusy((signal) => getMonthlyViews(title, lang, signal));
    t.title = title;
    setStatus("");
  } catch (err) {
    setFailure(err);
  }
  render();
  $("compareTopics").querySelectorAll<HTMLElement>("select")[topics.filter((x) => x.title).indexOf(t)]?.focus();
}

/** Returns false, leaving the last results alone, when there is nothing to compare. */
export async function compareTopics(requested: string[], country: string): Promise<boolean> {
  const wiki = wikiLang(country);
  const wanted = requested.slice(0, MAX_LINES);
  setStatus(`Comparing ${quoteList(wanted)} on ${wiki}.wikipedia.org…`);
  try {
    const [found, overall] = await whileBusy((signal) => Promise.all([
      mapLimit(wanted, MAX_LINES, async (topic, i): Promise<Topic> => {
        const articles = await searchArticles(topic, wiki, signal);
        const title = articles[0]?.title ?? null;
        return { topic, colour: i + 1, articles, title, data: title ? await getMonthlyViews(title, wiki, signal) : [] };
      }),
      getOverallChange(wiki, signal),
    ]));
    if (found.every((t) => !t.data.length)) {
      setStatus(`No ${wiki}.wikipedia.org article matches these topics. Try broader ones.`, "error");
      return false;
    }
    [topics, lang] = [found, wiki];
    $("compareOverall").textContent = describeOverall(overall);
  } catch (err) {
    setFailure(err);
    return false;
  }
  const missing = topics.filter((t) => !t.data.length).map((t) => t.topic);
  setStatus([missing.length && `Wikipedia has nothing to show for ${quoteList(missing)}.`, skippedNote(requested, MAX_LINES)].filter(Boolean).join(" "));
  render();
  return true;
}

export function initComparison(onOpenAlone: OpenAlone): void {
  openAlone = onOpenAlone;
  chooseWithArrows(scaleButtons);
  for (const btn of scaleButtons) {
    btn.addEventListener("click", () => {
      byPeak = btn.dataset.scale === "peak";
      render();
    });
  }
  let width = 0;
  // Draws once the chart is on screen, and again when its width changes.
  new ResizeObserver(() => {
    if (plot.clientWidth === width) return;
    width = plot.clientWidth;
    draw();
  }).observe(plot);
  busyChanged.on(() => topics.length && renderTopics());
  $("compareExport").addEventListener("click", () =>
    downloadCsv("wikipedia-comparison", ["topic", "article", "wiki", "month", "views"], topics.flatMap((t) => t.data.map((d) => [t.topic, t.title, `${lang}.wikipedia`, d.month, d.views]))),
  );
}
