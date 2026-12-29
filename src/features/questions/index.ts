// Questions tab: what people type into Google, Stack Exchange questions and Hacker News discussions.

import { isCancelled, messageOf } from "../../core/http";
import { plural, skippedNote } from "../../core/keywords";
import type { QuestionGroup } from "../../core/question-groups";
import { SE_SITES, searchHackerNews, searchStackExchange, type Discussion } from "../../sources/questions";
import { $, h, option, type Child } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtCompact, fmtDate, fmtInt } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { isBusy, setStatus, whileBusy } from "../../ui/status";
import { getCountry } from "../country";
import { searchedQuestions, type SearchedQuestions } from "./autocomplete";
import { countSearched, describeSearched, initSearched, renderSearched } from "./searched";

const siteSelect = $<HTMLSelectElement>("seSite");
const askOnly = $<HTMLInputElement>("hnAsk");

let asked: QuestionGroup[] = [];
let questions: Discussion[] = [];
let discussions: Discussion[] = [];
let lastTopic = "";
/** Kept while the topic and country stay the same, so changing an option doesn't ask Google again. */
let searched: { id: string; found: SearchedQuestions } | null = null;

const compact = (n: number, one: string, many?: string) => plural(n, one, many, fmtCompact.format(n));

/** `score` and `reply` name what is counted, e.g. "vote" and "answer". */
function listItem(d: Discussion, score: string, reply: string): HTMLLIElement {
  const open = d.answered === false;
  const views = d.views === undefined ? [] : [`${fmtCompact.format(d.views)} views`];
  const tags = d.tags?.slice(0, 5).map((t) => h("span", { className: "q-tag", textContent: t }));
  const meta: Child[] = [[compact(d.comments, reply), ...views, fmtDate.format(new Date(d.date))].join(" · ")];
  if (open) meta.push(h("span", { className: "tag open", textContent: "Unanswered" }));
  return h(
    "li",
    { className: open ? "unanswered" : "" },
    h("div", { className: "q-score" }, h("strong", { textContent: fmtCompact.format(d.score) }), ` ${plural(d.score, score, undefined, "").trim()}`),
    h(
      "div",
      {},
      h("a", { href: d.link, target: "_blank", rel: "noopener", textContent: d.title }),
      h("div", { className: "q-meta" }, ...meta),
      !!tags?.length && h("div", { className: "q-tags" }, ...tags),
    ),
  );
}

function renderList(id: string, result: PromiseSettledResult<unknown>, items: HTMLLIElement[]): void {
  const message = result.status === "rejected" ? messageOf(result.reason) : items.length ? null : "Nothing found.";
  $(id).replaceChildren(...(message ? [h("li", { className: "q-message", textContent: message })] : items));
}

async function getSearched(topic: string, country: string, signal: AbortSignal): Promise<SearchedQuestions> {
  const id = `${country}:${topic.toLowerCase()}`;
  if (searched?.id === id) return searched.found;
  const found = await searchedQuestions(topic, country, signal);
  if (!found.problem) searched = { id, found };
  return found;
}

export async function searchQuestions(topics: string[], country: string): Promise<void> {
  const topic = topics[0];
  lastTopic = topic;
  const site = siteSelect.value;
  setStatus(`Searching Google autocomplete, ${SE_SITES.find((s) => s.id === site)?.name ?? site} and Hacker News…`);
  const [ask, se, hn] = await whileBusy((signal) =>
    Promise.allSettled([getSearched(topic, country, signal), searchStackExchange(topic, site, signal), searchHackerNews(topic, askOnly.checked, signal)]),
  );

  const failures = [ask, se, hn].flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
  if (failures.some(isCancelled)) return setStatus("Cancelled.");

  asked = ask.status === "fulfilled" ? ask.value.groups : [];
  questions = se.status === "fulfilled" ? se.value.items : [];
  discussions = hn.status === "fulfilled" ? hn.value : [];
  renderSearched(ask, country);
  renderList("seList", se, questions.map((d) => listItem(d, "vote", "answer")));
  renderList("hnList", hn, discussions.map((d) => listItem(d, "point", "comment")));

  const quota = se.status === "fulfilled" ? se.value.quotaRemaining : null;
  $("seMeta").textContent = quota === null ? "" : `${quota} requests left today`;
  $("hnMeta").textContent = askOnly.checked ? "Ask HN only" : "";
  $("questionsResults").hidden = false;
  $("questionsEmpty").hidden = true;
  $<HTMLButtonElement>("questionsExport").disabled = !asked.length && !questions.length && !discussions.length;

  const unanswered = questions.filter((d) => d.answered === false).length;
  const count = (result: PromiseSettledResult<unknown>, n: number) => (result.status === "fulfilled" ? fmtInt.format(n) : "Unavailable");
  showHeadline("questionsHeadline", topic, [
    { label: "Questions searched for", value: ask.status === "fulfilled" ? fmtInt.format(countSearched(ask.value)) : "Unavailable" },
    { label: "Stack Exchange", value: count(se, questions.length) },
    { label: "Hacker News", value: count(hn, discussions.length) },
  ]);
  const found = [
    ask.status === "fulfilled" && describeSearched(ask.value),
    se.status === "fulfilled" && plural(questions.length, "Stack Exchange question"),
    hn.status === "fulfilled" && plural(discussions.length, "Hacker News discussion"),
  ].filter(Boolean);
  const parts = [
    found.length ? `${found.join(", ").replace(/, ([^,]*)$/, " and $1")} for “${topic}”.` : `Couldn't search for “${topic}”.`,
    ...failures.map(messageOf),
    unanswered && `${plural(unanswered, "question")} without an accepted or upvoted answer.`,
    skippedNote(topics, 1),
  ];
  setStatus(parts.filter(Boolean).join(" "), failures.length ? "error" : "ok");
}

function exportCsv(): void {
  downloadCsv(
    "questions",
    ["source", "title", "link", "score", "answers_or_comments", "views", "answered", "date", "tags"],
    [
      ...asked.flatMap((g) => g.questions.map((q) => ["google-autocomplete", q])),
      ...questions.map((d) => [siteSelect.value, d.title, d.link, d.score, d.comments, d.views, d.answered, d.date.slice(0, 10), d.tags?.join("; ")]),
      ...discussions.map((d) => ["hackernews", d.title, d.link, d.score, d.comments, null, null, d.date.slice(0, 10), null]),
    ],
  );
}

export function initQuestions(): void {
  initSearched();
  siteSelect.append(...SE_SITES.map((s) => option(s.id, s.name)));
  $("questionsExport").addEventListener("click", exportCsv);
  for (const choice of [siteSelect, askOnly]) {
    // Search again with the new choice, if there's already a search.
    choice.addEventListener("change", () => lastTopic && !isBusy() && void searchQuestions([lastTopic], getCountry()));
  }
}
