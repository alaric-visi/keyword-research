// Volumes tab: choosing between seodata.dev and Bing, and showing the right list.

import { setSource, setTab, sourceChanged, tabChanged, view, type Source } from "../../store/view";
import { chooseWithArrows, markChosen } from "../../ui/choice";
import { $ } from "../../ui/dom";
import { revealResults } from "../../ui/layout";
import { busyChanged, setStatus } from "../../ui/status";
import { setCountry } from "../country";
import { MAX_BATCH } from "./batch";
import { initBingList, renderBingList, runBingLookups } from "./bing";
import { bingRows, listsChanged, rows } from "../projects/lists";
import { initSeodataList, renderSeodataList } from "./seodata-list";
import { runLookups } from "./seodata-lookups";

const sourceButtons = document.querySelectorAll<HTMLButtonElement>("#sourceSeg button");

const EMPTY: Record<Source, string> = {
  bing: "Search for a keyword to see its weekly Bing impressions. This needs a Bing Webmaster Tools API key, which you can add under API keys.",
  seodata:
    "Search above to see how many people look for it each month, what a click costs, how interest moves through the year, and related keywords.",
};

/** Only while the tab is open, because drawing the headline asks Wikipedia for figures. */
function render(): void {
  if (view.tab !== "volumes") return;
  const bing = view.source === "bing";
  $("resultsSection").hidden = bing || rows.size === 0;
  $("bingSection").hidden = !bing || bingRows.size === 0;
  $("empty").hidden = (bing ? bingRows : rows).size > 0;
  $("emptyText").textContent = EMPTY[view.source];
  markChosen(sourceButtons, (btn) => btn.dataset.source === view.source, "ariaChecked");
  if (bing) renderBingList();
  else renderSeodataList();
}

export async function searchVolumes(keywords: string[], country: string): Promise<void> {
  if (keywords.length > MAX_BATCH) return setStatus(`That's ${keywords.length} keywords. Search up to ${MAX_BATCH} at a time, or press “Import a list” to save them all and look them up in turn.`, "error");
  await (view.source === "bing" ? runBingLookups(keywords, country) : runLookups(keywords, country, true));
}

/** Switches to this tab and looks the keywords up on seodata.dev. */
export function lookUpFromAnotherTab(keywords: string[], country: string): void {
  setTab("volumes");
  if (view.source !== "seodata") setSource("seodata");
  setCountry(country);
  revealResults();
  void runLookups(keywords, country, true);
}

export function initVolumes(): void {
  initSeodataList((row) => void runLookups([row.keyword], row.country, false));
  initBingList();
  chooseWithArrows(sourceButtons);
  for (const btn of sourceButtons) btn.addEventListener("click", () => setSource(btn.dataset.source as Source));
  sourceChanged.on(() => {
    setStatus("");
    render();
  });
  for (const event of [listsChanged, tabChanged]) event.on(render);
  busyChanged.on((busy) => {
    document.querySelectorAll<HTMLButtonElement>("button[data-expand], #sourceSeg button").forEach((btn) => (btn.disabled = busy));
  });
  render();
}
