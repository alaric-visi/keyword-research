// Plan tab: the open project's keywords grouped into topics, in order of priority.

import { INTENT_LABEL, INTENTS } from "../../core/intent";
import { plural } from "../../core/keywords";
import { buildPlan, intentOf, keywordPriority, planFigures, type PlannedTopic } from "../../core/plan";
import { isWaiting } from "../../core/research-list";
import { buildTopics, type Topic } from "../../core/topics";
import { positionOf, positionsChanged, positionsFrom } from "../../store/site-positions";
import { currentProject, projectOpened, projectsChanged } from "../../store/projects";
import { tabChanged, view } from "../../store/view";
import { $, option } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt, orDash } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { busyChanged, isBusy } from "../../ui/status";
import { listsChanged, rows, saveRows, severalCountries } from "../projects/lists";
import { initBrief } from "./brief";
import { initReport } from "./report";
import { checkDifficulty, needsDifficulty } from "./difficulty";
import { topicView } from "./topic-view";
import { checkTrends, MAX_TRENDS } from "./trends";
import { initWeights, showExample } from "./weights";

const PAGE = 50;

const filter = $<HTMLInputElement>("planFilter");
const intentFilter = $<HTMLSelectElement>("planIntent");
const tagFilter = $<HTMLSelectElement>("planTag");
const trendsButton = $<HTMLButtonElement>("planTrends");
const difficultyButton = $<HTMLButtonElement>("planDifficulty");
const more = $<HTMLButtonElement>("planMore");

/** Kept until the list changes, so moving a weight is quick. */
let topics: Topic[] | null = null;
let plan: PlannedTopic[] = [];
let shown = PAGE;
let savingText = false;
const open = new Set<string>();
let brief: (topic: PlannedTopic) => void;

/** Topics with at least one keyword that passes every filter. */
function matching(): PlannedTopic[] {
  const text = filter.value.trim().toLowerCase();
  return plan.filter((topic) =>
    topic.keywords.some(
      (r) =>
        r.keyword.toLowerCase().includes(text) &&
        (!intentFilter.value || (intentOf(r) ?? "unclear") === intentFilter.value) &&
        (!tagFilter.value || r.tags.includes(tagFilter.value)),
    ),
  );
}

const withoutTrend = () => matching().filter((t) => !t.trend).slice(0, MAX_TRENDS);

const withoutDifficulty = () => matching().flatMap((t) => t.keywords).filter(needsDifficulty);

function renderChecks(): void {
  const count = withoutTrend().length;
  trendsButton.disabled = !count || isBusy();
  trendsButton.textContent = count ? `Check trends (${count})` : "Check trends";
  const unchecked = withoutDifficulty().length;
  difficultyButton.disabled = !unchecked || isBusy();
  difficultyButton.textContent = unchecked ? `Check difficulty (${fmtInt.format(unchecked)})` : "Check difficulty";
}

function renderTags(): void {
  const tags = [...new Set([...rows.values()].flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b));
  const chosen = tagFilter.value;
  tagFilter.replaceChildren(option("", "Any tag"), ...tags.map((t) => option(t)));
  tagFilter.value = tags.includes(chosen) ? chosen : "";
  tagFilter.hidden = !tags.length;
}

/** The tag, note or intent menu in use, if any. */
function fieldInUse(): HTMLInputElement | HTMLSelectElement | null {
  const active = document.activeElement;
  const isField = (active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && $("planTopics").contains(active);
  return isField ? active : null;
}

/** Saves a tag or note that's still being typed, because redrawing replaces its box. */
function saveHalfTyped(): void {
  const field = fieldInUse();
  if (field instanceof HTMLInputElement) field.dispatchEvent(new Event("change"));
}

/** Puts the visitor back where they were, with the text exactly as they had typed it. */
function returnTo(old: HTMLInputElement | HTMLSelectElement): void {
  const field = [...$("planTopics").querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-field]")].find((el) => el.dataset.field === old.dataset.field);
  field?.focus();
  if (!(field instanceof HTMLInputElement) || !(old instanceof HTMLInputElement)) return;
  field.value = old.value;
  field.setSelectionRange(old.selectionStart, old.selectionEnd);
}

function renderTopics(): void {
  const matches = matching();
  const list = $("planTopics");
  const inUse = fieldInUse();
  const several = severalCountries(rows);
  const showDifficulty = plan.some((t) => t.difficulty !== null);
  list.classList.toggle("has-difficulty", showDifficulty);
  list.replaceChildren(...matches.slice(0, shown).map((topic) => topicView(topic, { open, severalCountries: several, showDifficulty, brief, saveText })));
  if (inUse) returnTo(inUse);
  $("planCount").textContent = `${matches.length === plan.length ? "" : `${fmtInt.format(matches.length)} of `}${plural(plan.length, "topic", undefined, fmtInt.format(plan.length))}`;
  $("planNone").hidden = matches.length > 0;
  more.hidden = matches.length <= shown;
  more.textContent = `Show ${Math.min(PAGE, matches.length - shown)} more`;
  renderChecks();
}

function saveText(): void {
  savingText = true;
  saveRows();
  savingText = false;
  renderTags();
}

function render(): void {
  if (view.tab !== "plan" || savingText) return;
  saveHalfTyped();
  $("planResults").hidden = !rows.size;
  $("planEmpty").hidden = rows.size > 0;
  if (!rows.size) return;
  const { name, notes, weights } = currentProject();
  plan = buildPlan((topics ??= buildTopics([...rows.values()])), weights, positionOf);
  const { demand, added } = planFigures(plan);
  showHeadline("planHeadline", name, [
    { label: "Searches a month", value: orDash(demand, fmtInt.format) },
    { label: "Topics", value: fmtInt.format(plan.length) },
    { label: "Keywords", value: fmtInt.format(rows.size) },
    { label: "Not looked up", value: fmtInt.format([...rows.values()].filter(isWaiting).length) },
  ]);
  $("planNotes").textContent = notes;
  const from = positionsFrom();
  $("planPositions").textContent = from ? `Google positions are for ${from.site}, ${from.dates}, in all countries.` : "";
  $("planOnce").textContent =
    demand !== null && added > demand
      ? `Near-duplicates are counted once, using the busiest. Adding up every keyword would have given ${fmtInt.format(added)}.`
      : "No near-duplicates were counted twice.";
  showExample(plan.find((t) => t.priority.score !== null));
  renderTags();
  renderTopics();
}

function exportCsv(): void {
  const { weights } = currentProject();
  downloadCsv(
    "keyword-plan",
    ["topic", "topic_priority", "topic_searches", "keyword", "country", "same_search_as", "volume", "cpc", "ad_competition", "intent", "intent_chosen_by", "trend_year_on_year_pct", "wikipedia_year_on_year_pct", "google_position", "priority", "tags", "note", "ranking_difficulty", "difficulty_checked"],
    matching().flatMap((topic) =>
      topic.groups.flatMap(({ main, others }) =>
        [main, ...others].map((r) => {
          const position = positionOf(r.keyword);
          const { score } = keywordPriority(r, topic.trend, position, weights);
          const round = (n: number | null | undefined) => (n === null || n === undefined ? null : Math.round(n));
          const percent = (n: number | null | undefined) => round(n === null || n === undefined ? null : n * 100);
          return [
            topic.main.keyword, round(topic.priority.score), topic.demand, r.keyword, r.country, r === main ? null : main.keyword, r.volume, r.cpc, r.competition,
            intentOf(r), r.intent ? "you" : intentOf(r) && "rules", percent(topic.trend?.change), percent(topic.trend?.overall), position, round(score), r.tags.join("; "), r.note, r.difficulty?.score, r.difficulty?.checkedAt.slice(0, 10),
          ];
        }),
      ),
    ),
  );
}

export function initPlan(): void {
  brief = initBrief();
  initWeights(render);
  intentFilter.append(...INTENTS.map((i) => option(i, INTENT_LABEL[i])), option("unclear", "Unclear"));
  for (const el of [filter, intentFilter, tagFilter]) {
    el.addEventListener("input", () => {
      shown = PAGE;
      renderTopics();
    });
  }
  more.addEventListener("click", () => {
    const next = shown;
    shown += PAGE;
    renderTopics();
    $("planTopics").children[next]?.querySelector("summary")?.focus();
  });
  trendsButton.addEventListener("click", () => void checkTrends(withoutTrend()));
  difficultyButton.addEventListener("click", () => void checkDifficulty(withoutDifficulty()));
  $("planExport").addEventListener("click", exportCsv);
  const report = initReport();
  $("planReport").addEventListener("click", () => report(plan));
  projectOpened.on(() => {
    open.clear();
    shown = PAGE;
  });
  listsChanged.on(() => (topics = null));
  for (const event of [listsChanged, projectsChanged, tabChanged, positionsChanged]) event.on(render);
  busyChanged.on(renderChecks);
  render();
}
