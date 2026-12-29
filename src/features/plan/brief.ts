// The drawer that shows a topic's content brief, to copy or download.

import { buildBrief, toMarkdown } from "../../core/brief";
import { countryName } from "../../core/countries";
import type { PlannedTopic } from "../../core/plan";
import { seasonality } from "../../core/trend-figures";
import { subjectOf } from "../../core/words";
import { currentProject } from "../../store/projects";
import { copyDocument, toElement } from "../../ui/blocks";
import { $ } from "../../ui/dom";
import { downloadText, fileName } from "../../ui/download";
import { setupDrawer } from "../../ui/drawer";
import { fmtDate, fmtInt, fmtMoney, fmtPct } from "../../ui/format";
import { describeSeason } from "../../ui/season-chart";
import { searchedQuestions } from "../questions/autocomplete";
import { getInterest } from "../volumes/interest";

const page = $("briefPage");
const message = $("briefStatus");
const buttons = ["briefCopy", "briefDownload"].map((id) => $<HTMLButtonElement>(id));

let markdown = "";
let subject = "";
let loading = new AbortController();

async function seasonOf({ main, trend }: PlannedTopic, signal: AbortSignal): Promise<string | null> {
  if (trend && !trend.article) return null; // None matched, or the visitor said it was the wrong one.
  const interest = await getInterest(subjectOf(main.keyword), main.country, signal);
  return interest && `${describeSeason(seasonality(interest.months))} From views of the Wikipedia article “${interest.article}”.`;
}

async function openBrief(panel: HTMLDialogElement, topic: PlannedTopic): Promise<void> {
  loading.abort();
  loading = new AbortController();
  const { signal } = loading;
  const { main } = topic;
  page.replaceChildren();
  message.textContent = "Collecting questions and seasonality…";
  for (const button of buttons) button.disabled = true;
  if (!panel.open) panel.showModal();

  const [questions, season] = await Promise.allSettled([searchedQuestions(subjectOf(main.keyword), main.country, signal), seasonOf(topic, signal)]);
  if (signal.aborted) return;
  const { name, notes } = currentProject();
  const blocks = buildBrief({
    topic,
    project: name,
    notes,
    country: countryName(main.country),
    date: fmtDate.format(new Date()),
    questions: questions.status === "fulfilled" ? questions.value.groups : null,
    season: season.status === "fulfilled" ? season.value : "Interest through the year couldn't be loaded.",
    show: { count: fmtInt.format, money: fmtMoney.format, percent: fmtPct },
  });
  markdown = toMarkdown(blocks);
  subject = main.keyword;
  page.replaceChildren(...blocks.map(toElement));
  message.textContent = questions.status === "fulfilled" ? questions.value.problem : "";
  for (const button of buttons) button.disabled = false;
}

async function copy(): Promise<void> {
  message.textContent = (await copyDocument(page, markdown)) ? "Copied. Paste it into your document." : "Your browser blocked copying. Use Download instead.";
}

export function initBrief(): (topic: PlannedTopic) => void {
  const panel = setupDrawer("briefPanel");
  panel.addEventListener("close", () => loading.abort());
  $("briefCopy").addEventListener("click", () => void copy());
  $("briefDownload").addEventListener("click", () => downloadText(`brief-${fileName(subject)}.md`, markdown, "text/markdown"));
  return (topic) => void openBrief(panel, topic);
}
