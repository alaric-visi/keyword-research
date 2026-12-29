// Trends tab: interest over time from Wikipedia monthly pageviews, for one topic or several.

import { plural } from "../../core/keywords";
import { seasonality, trendFigures } from "../../core/trend-figures";
import { articleUrl, getMonthlyViews, searchArticles, wikiLang, type MonthViews, type WikiArticle } from "../../sources/wikipedia";
import { chip } from "../../ui/choice";
import { createStrip } from "../../ui/demand-strip";
import { $, h } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt, fmtPct, monthLabel, orDash } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { busiestMonth, describeSeason, drawSeason } from "../../ui/season-chart";
import { isBusy, setFailure, setStatus, whileBusy } from "../../ui/status";
import { describeOverall, getOverallChange } from "../volumes/overall";
import { compareTopics, initComparison } from "./compare";

const results = $("trendsResults");
const comparison = $("compareResults");
const empty = $("trendsEmpty");
const strip = createStrip("trendStrip", { height: 220 });

interface Trend {
  title: string;
  lang: string;
  data: MonthViews[];
  /** Year-on-year change for the whole of Wikipedia. */
  overall: number | null;
}

let articles: WikiArticle[] = [];
let lang = "en";
let current: Trend | null = null;

/** One button per matching article, so another can be tried, or the only one tried again. */
function renderArticles(): void {
  const box = $("trendArticles");
  const hadFocus = box.contains(document.activeElement);
  box.hidden = articles.length < (current ? 2 : 1);
  box.replaceChildren(
    ...articles.map(({ title, snippet }) => chip(title, title === current?.title, () => !isBusy() && void loadArticle(title), { title: snippet })),
  );
  if (hadFocus) box.querySelector<HTMLElement>(".on")?.focus();
}

function renderArticle({ title, lang: wiki, data, overall }: Trend): void {
  const season = seasonality(data);
  const link = h("a", { href: articleUrl(title, wiki), target: "_blank", rel: "noopener", textContent: title });
  results.hidden = false;
  comparison.hidden = true;
  empty.hidden = true;
  $("trendDetail").hidden = !data.length;
  if (!data.length) {
    showHeadline("trendHeadline", title, []);
    return strip.showMessage("Nobody has viewed this article in the last 3 years, or Wikipedia has no record of it.");
  }
  const { average, change } = trendFigures(data);
  showHeadline("trendHeadline", title, [
    { label: "Views a month", value: fmtInt.format(Math.round(average)) },
    { label: "Year on year", value: orDash(change, fmtPct), cls: change === null ? "" : change >= 0 ? "low" : "high" },
    { label: "Usually busiest", value: busiestMonth(season) },
    { label: "Wikipedia", value: `${wiki}.wikipedia` },
  ]);
  strip.show(
    { points: data.map((d) => ({ label: monthLabel(d.month), value: d.views, mark: d.month.endsWith("-01") ? d.month.slice(0, 4) : undefined })), unit: "views", period: "month" },
    "Monthly views of the Wikipedia article ",
    link,
    `. A stand-in for interest in the topic, not search volume.${describeOverall(overall)}`,
  );
  $("trendCount").textContent = `${plural(data.length, "month")} of views`;
  $("seasonSummary").textContent = describeSeason(season);
  drawSeason($("trendSeason"), season);
}

async function loadArticle(title: string): Promise<void> {
  setStatus(`Loading views for “${title}”…`);
  try {
    const [data, overall] = await whileBusy((signal) => Promise.all([getMonthlyViews(title, lang, signal), getOverallChange(lang, signal)]));
    current = { title, lang, data, overall };
    renderArticle(current);
    setStatus("");
  } catch (err) {
    setFailure(err);
  }
  renderArticles();
}

/** Leaves the comparison to show one of its topics. */
async function openAlone(matches: WikiArticle[], title: string, wiki: string): Promise<void> {
  [articles, lang, current] = [matches, wiki, null];
  await loadArticle(title);
  $("trendArticles").querySelector<HTMLElement>(".on")?.focus();
}

export async function searchTrends(topics: string[], country: string): Promise<void> {
  if (topics.length > 1) {
    if (!(await compareTopics(topics, country))) return;
    articles = [];
    current = null;
    $("trendArticles").hidden = results.hidden = empty.hidden = true;
    comparison.hidden = false;
    return;
  }
  const topic = topics[0];
  const wiki = wikiLang(country);
  setStatus(`Searching ${wiki}.wikipedia.org for “${topic}”…`);
  try {
    articles = await whileBusy((signal) => searchArticles(topic, wiki, signal));
  } catch (err) {
    return setFailure(err);
  }
  lang = wiki;
  current = null;
  results.hidden = comparison.hidden = true;
  empty.hidden = false;
  if (articles.length) return loadArticle(articles[0].title);
  renderArticles();
  setStatus(`No ${wiki}.wikipedia.org article matches “${topic}”. Try a broader topic.`, "error");
}

export function initTrends(): void {
  initComparison(openAlone);
  $("trendExport").addEventListener("click", () => {
    if (!current) return;
    const { title, lang: wiki, data } = current;
    downloadCsv("wikipedia-views", ["article", "wiki", "month", "views"], data.map((d) => [title, `${wiki}.wikipedia`, d.month, d.views]));
  });
}
