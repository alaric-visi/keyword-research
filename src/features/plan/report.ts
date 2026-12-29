// The drawer that shows the client report, to print, save as a PDF or copy.

import { toMarkdown, type Block } from "../../core/brief";
import { countryName } from "../../core/countries";
import { planFigures, type PlannedTopic } from "../../core/plan";
import { buildReport } from "../../core/report";
import { currentProject, saveProjects } from "../../store/projects";
import { siteSearches } from "../../store/site-searches";
import { copyDocument, toElement } from "../../ui/blocks";
import { $ } from "../../ui/dom";
import { setupDrawer } from "../../ui/drawer";
import { fmtDate, fmtInt, fmtMoney, fmtPct } from "../../ui/format";
import { rows, severalCountries } from "../projects/lists";

const panel = setupDrawer("reportPanel");
const page = $("reportPage");
const intro = $<HTMLTextAreaElement>("reportIntro");
const limit = $<HTMLSelectElement>("reportTopics");
const message = $("reportStatus");

let topics: PlannedTopic[] = [];
let blocks: Block[] = [];

function render(): void {
  const { name, weights } = currentProject();
  const site = siteSearches();
  blocks = buildReport({
    project: name,
    date: fmtDate.format(new Date()),
    intro: intro.value,
    topics,
    limit: Number(limit.value) || topics.length,
    figures: planFigures(topics),
    weights,
    countryOf: severalCountries(rows) ? ({ main }) => countryName(main.country) : null,
    site,
    show: { count: fmtInt.format, money: fmtMoney.format, percent: fmtPct },
  });
  page.replaceChildren(...blocks.map(toElement));
  $("reportSite").hidden = !!site;
}

/** Browsers suggest the page's title as the name of a PDF. */
function printReport(): void {
  const { title } = document;
  document.title = `${currentProject().name} keyword report`;
  addEventListener("afterprint", () => (document.title = title), { once: true });
  print();
}

export function initReport(): (plan: PlannedTopic[]) => void {
  for (const field of [intro, limit]) field.addEventListener("input", render);
  intro.addEventListener("change", () => {
    currentProject().reportIntro = intro.value.trim();
    if (!saveProjects()) message.textContent = "Your browser couldn't save the introduction, because its storage is full or blocked. It is still in this report.";
  });
  $("reportPrint").addEventListener("click", printReport);
  $("reportCopy").addEventListener("click", async () => {
    message.textContent = (await copyDocument(page, toMarkdown(blocks))) ? "Copied. Paste it into your document." : "Your browser blocked copying. Print it or save it as a PDF instead.";
  });
  return (plan) => {
    topics = plan;
    intro.value = currentProject().reportIntro;
    message.textContent = "";
    render();
    panel.showModal();
  };
}
