// Ideas tab: long-tail keyword ideas in one list. Ticked ideas can be sent to seodata.dev for volumes.

import { countryName } from "../../core/countries";
import { skippedNote } from "../../core/keywords";
import type { Expansion } from "../../sources/suggest";
import { bingKey } from "../../store/keys";
import { $, h } from "../../ui/dom";
import { downloadCsv } from "../../ui/download";
import { fmtInt } from "../../ui/format";
import { showHeadline } from "../../ui/headline";
import { setStatus, whileBusy } from "../../ui/status";
import { createTable, keywordColumn, numberColumn } from "../../ui/table";
import { setupTickedActions } from "../ticked-actions";
import { collectIdeas, SOURCE_LABEL, type Idea, type SourceId } from "./collect";

const MAX_SEEDS = 3;
/** Redraw the list after this many autocomplete replies, so ideas appear as they arrive. */
const REDRAW_EVERY = 6;

const ideas = new Map<string, Idea>();
let seeds: string[] = [];
let country = "us";

const table = createTable<Idea>({
  section: "ideasResults",
  filter: "ideasFilter",
  count: "ideasCount",
  noun: "ideas",
  noMatches: "No ideas match this filter.",
  rows: () => [...ideas.values()],
  text: (i) => i.keyword,
  sortedBy: "Found in",
  tieBreak: (a, b) => (b.bing ?? -1) - (a.bing ?? -1) || a.keyword.localeCompare(b.keyword),
  onTick: () => updateActions(),
  columns: [
    keywordColumn("Idea", (i) => i.keyword, (i) => i.note && h("span", { className: "note", textContent: i.note })),
    {
      label: "Found in",
      sortBy: (i) => i.sources.size,
      cell: (i) => h("span", { className: "badges" }, ...[...i.sources].map((s) => h("span", { className: "badge", textContent: SOURCE_LABEL[s] }))),
    },
    numberColumn("Bing impr.", (i) => i.bing, fmtInt.format, { title: "Bing impressions over the last 6 months" }),
  ],
});

const tickedKeywords = () => table.ticked().map((i) => i.keyword);
const updateActions = setupTickedActions({ volumes: "ideasSend", add: "ideasAdd", noun: "ideas", ticked: tickedKeywords, country: () => country });

function render(): void {
  $("ideasResults").hidden = ideas.size === 0;
  $("ideasEmpty").hidden = ideas.size > 0;
  if (!ideas.size) return;
  const shared = [...ideas.values()].filter((i) => i.sources.size > 1).length;
  showHeadline("ideasHeadline", seeds.join(", "), [
    { label: "Ideas found", value: fmtInt.format(ideas.size) },
    { label: "In several sources", value: fmtInt.format(shared) },
    { label: "Country", value: countryName(country) },
  ]);
  table.render();
}

export async function searchIdeas(requested: string[], searchCountry: string): Promise<void> {
  const boxes = document.querySelectorAll<HTMLInputElement>('input[name="ideaSource"]:checked');
  const sources = new Set([...boxes].map((box) => box.value as SourceId));
  if (!sources.size) return setStatus("Tick at least one source.", "error");

  seeds = requested.slice(0, MAX_SEEDS);
  country = searchCountry;
  ideas.clear();
  table.untickAll();
  render();

  const { problems, cancelled } = await whileBusy(async (signal) => {
    const onProgress = (done: number, total: number) => {
      setStatus(`Collecting ideas… ${done} of ${total} autocomplete requests`);
      if (done % REDRAW_EVERY === 0) render();
    };
    const expansion = $<HTMLSelectElement>("ideaExpand").value as Expansion;
    const problems = await collectIdeas(ideas, { seeds, country, sources, expansion, bingKey: bingKey.value, signal, onProgress });
    return { problems, cancelled: signal.aborted };
  });
  render();

  const found = `${cancelled ? "Cancelled. " : ""}Found ${fmtInt.format(ideas.size)} ideas.`;
  const notes = problems.map((p) => `${p.replace(/\.+$/, "")}.`);
  setStatus([found, ...notes, skippedNote(requested, MAX_SEEDS)].filter(Boolean).join(" "), problems.length && !ideas.size ? "error" : "ok");
}

async function copy(): Promise<void> {
  const ticked = new Set(tickedKeywords());
  const keywords = table.visible().map((i) => i.keyword).filter((k) => !ticked.size || ticked.has(k));
  try {
    await navigator.clipboard.writeText(keywords.join("\n"));
    setStatus(`Copied ${keywords.length} ideas.`, "ok");
  } catch {
    setStatus("Your browser blocked copying. Use Export CSV instead.", "error");
  }
}

export function initIdeas(): void {
  $("ideasCopy").addEventListener("click", () => void copy());
  $("ideasExport").addEventListener("click", () =>
    downloadCsv(
      "keyword-ideas",
      ["idea", "sources", "source_count", "bing_impressions", "note"],
      table.visible().map((i) => [i.keyword, [...i.sources].map((s) => SOURCE_LABEL[s]).join("; "), i.sources.size, i.bing, i.note]),
    ),
  );
}
