// One topic on the Plan tab: a summary line that opens to show its keywords.

import { guessIntent, INTENT_LABEL, INTENTS, isIntent } from "../../core/intent";
import { normalise, plural } from "../../core/keywords";
import { keywordPriority, type PlannedTopic } from "../../core/plan";
import { explainPriority, type Priority } from "../../core/priority";
import type { Row } from "../../core/research-list";
import { articleUrl } from "../../sources/wikipedia";
import { currentProject } from "../../store/projects";
import { positionOf, positionsFrom } from "../../store/site-positions";
import { button, h, option, type Child } from "../../ui/dom";
import { fmtDate, fmtInt, fmtMoney, fmtPct, orDash } from "../../ui/format";
import { saveRows } from "../projects/lists";
import { describeOverall } from "../volumes/overall";
import { countryTag } from "../volumes/cells";

export interface TopicActions {
  /** Ids of the topics left open, so redrawing doesn't close them. */
  open: Set<string>;
  severalCountries: boolean;
  /** Whether any topic has a difficulty, so that the column is worth having. */
  showDifficulty: boolean;
  brief: (topic: PlannedTopic) => void;
  /** Saves tags and notes without redrawing, which would get in the way of the click or Tab that ended the edit. */
  saveText: () => void;
}

const showScore = ({ score }: Priority) => orDash(score, (s) => String(Math.round(s)));
const showCount = (n: number | null) => orDash(n, fmtInt.format);
const showMoney = (n: number | null) => orDash(n, fmtMoney.format);

const cell = (name: string, label: string, ...content: Child[]) => h("span", { className: `topic-${name}` }, h("span", { className: "topic-label", textContent: label }), ...content);

function scoreBar(score: number): HTMLElement {
  const bar = h("span", { className: "topic-bar", ariaHidden: "true" });
  bar.style.setProperty("--score", String(Math.round(score)));
  return bar;
}

const trendText = ({ trend }: PlannedTopic) => (trend ? orDash(trend.change, fmtPct) : "Not checked");

function summary(topic: PlannedTopic, { severalCountries, showDifficulty }: TopicActions): HTMLElement {
  const { main, keywords, groups, intent } = topic;
  const repeats = keywords.length - groups.length;
  const count = `${plural(keywords.length, "keyword")}${repeats ? `, ${repeats} the same as another` : ""}`;
  return h(
    "summary",
    {},
    cell("score", "Priority", h("strong", { textContent: showScore(topic.priority) }), topic.priority.score !== null && scoreBar(topic.priority.score)),
    h("span", { className: "topic-name" }, h("span", {}, main.keyword, severalCountries && countryTag(main.country)), h("span", { className: "muted small", textContent: count })),
    cell("intent", "Intent", intent ? INTENT_LABEL[intent] : "Unclear"),
    cell("num", "Searches", showCount(topic.demand)),
    cell("num", "CPC", showMoney(topic.cpc)),
    cell("num", "Trend", trendText(topic)),
    showDifficulty && cell("num", "Difficulty", orDash(topic.difficulty, String)),
  );
}

function intentMenu(row: Row): HTMLSelectElement {
  const guess = guessIntent(row.keyword);
  const automatic = guess ? `${INTENT_LABEL[guess.intent]} (auto)` : "Unclear (auto)";
  const menu = h(
    "select",
    { className: "select-input", ariaLabel: `Intent of ${row.keyword}`, title: guess ? `The rules chose ${INTENT_LABEL[guess.intent].toLowerCase()} because of “${guess.because}”` : "No rule matches these words", dataset: { field: `intent:${row.id}` } },
    option("", automatic),
    ...INTENTS.map((i) => option(i, INTENT_LABEL[i])),
  );
  menu.value = row.intent ?? "";
  menu.addEventListener("change", () => {
    row.intent = isIntent(menu.value) ? menu.value : null;
    saveRows();
  });
  return menu;
}

function textField(row: Row, label: string, value: string, save: (value: string) => void, saveText: () => void): HTMLInputElement {
  const input = h("input", { type: "text", className: "text-input", value, ariaLabel: `${label} for ${row.keyword}`, dataset: { field: `${label}:${row.id}` } });
  input.addEventListener("change", () => {
    save(input.value);
    saveText();
  });
  return input;
}

const difficultyCell = ({ difficulty }: Row) =>
  h("td", { className: "num", textContent: difficulty ? orDash(difficulty.score, String) : "Not checked", title: difficulty ? `DataForSEO, ${fmtDate.format(new Date(difficulty.checkedAt))}` : "" });

function keywordRow(row: Row, topic: PlannedTopic, sameAs: Row | null, { showDifficulty, saveText }: TopicActions): HTMLTableRowElement {
  const { weights } = currentProject();
  const position = positionOf(row.keyword);
  const score = keywordPriority(row, topic.trend, position, weights);
  const note = sameAs && h("span", { className: "note", textContent: `same search as “${sameAs.keyword}”` });
  return h(
    "tr",
    { className: sameAs ? "is-repeat" : "" },
    h("td", { className: "col-kw" }, h("span", { className: "kw", textContent: row.keyword }), note),
    h("td", { className: "num", textContent: row.noData ? "No data" : showCount(row.volume) }),
    h("td", { className: "num", textContent: showMoney(row.cpc) }),
    showDifficulty && difficultyCell(row),
    positionsFrom() && h("td", { className: "num", textContent: position ? position.toFixed(1) : "—" }),
    h("td", { className: "num", textContent: showScore(score), title: explainPriority(score, weights) }),
    h("td", {}, intentMenu(row)),
    h("td", {}, textField(row, "Tags", row.tags.join(", "), (v) => (row.tags = [...new Set(v.split(",").map(normalise).filter(Boolean))]), saveText)),
    h("td", {}, textField(row, "Note", row.note, (v) => (row.note = v.trim()), saveText)),
  );
}

function trendLine({ trend, keywords }: PlannedTopic): HTMLElement | null {
  if (!trend) return null;
  if (!trend.article) return h("p", { textContent: "Trend: no Wikipedia article to measure this topic by." });
  const wrong = button({ className: "link", textContent: "Wrong article? Leave it out" }, () => {
    for (const row of keywords) if (row.trend) row.trend = { ...row.trend, change: null, article: null };
    saveRows();
  });
  const link = h("a", { href: articleUrl(trend.article, trend.lang), target: "_blank", rel: "noopener", textContent: trend.article });
  return h("p", {}, "Trend: ", trend.change === null ? "under two years of" : `${fmtPct(trend.change)} year on year, from`, " views of the Wikipedia article ", link, `.${trend.change === null ? "" : describeOverall(trend.overall)} `, wrong);
}

function details(topic: PlannedTopic, actions: TopicActions): HTMLElement {
  const create = button({ className: "btn", textContent: "Create brief", ariaLabel: `Create brief for ${topic.main.keyword}` }, () => actions.brief(topic));
  const headings = ["Keyword", "Searches", "CPC", ...(actions.showDifficulty ? ["Difficulty"] : []), ...(positionsFrom() ? ["Google position"] : []), "Priority", "Intent", "Tags", "Note"].map((label) =>
    h("th", { scope: "col", className: ["Searches", "CPC", "Difficulty", "Google position", "Priority"].includes(label) ? "num" : "", textContent: label }),
  );
  const list = topic.groups.flatMap(({ main, others }) => [keywordRow(main, topic, null, actions), ...others.map((r) => keywordRow(r, topic, main, actions))]);
  return h(
    "div",
    { className: "topic-body" },
    h("div", { className: "topic-about" }, h("div", {}, h("p", {}, "Priority: ", explainPriority(topic.priority, currentProject().weights)), trendLine(topic)), create),
    h("div", { className: "table-wrap" }, h("table", { className: "results" }, h("thead", {}, h("tr", {}, ...headings)), h("tbody", {}, ...list))),
  );
}

/** The keywords are only built when the topic is opened, because there may be hundreds. */
export function topicView(topic: PlannedTopic, actions: TopicActions): HTMLLIElement {
  const { open } = actions;
  const view = h("details", { className: "topic", open: open.has(topic.id) }, summary(topic, actions));
  const fill = () => {
    if (view.open) open.add(topic.id);
    else open.delete(topic.id);
    if (view.open && view.children.length === 1) view.append(details(topic, actions));
  };
  view.addEventListener("toggle", fill);
  if (view.open) fill();
  return h("li", {}, view);
}
