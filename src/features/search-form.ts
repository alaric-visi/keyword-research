// The search box, its wording for each tab, and sending searches to the right tab.

import { parseKeywords } from "../core/keywords";
import { allowanceChanged, currentAllowance, describeAllowance } from "../store/allowance";
import { showingBingVolumes, sourceChanged, tabChanged, view, type Tab } from "../store/view";
import { $ } from "../ui/dom";
import { revealResults } from "../ui/layout";
import { busyChanged, isBusy } from "../ui/status";
import { getCountry } from "./country";

/** The tabs that use the search box. */
type SearchTab = Exclude<Tab, "mysite" | "plan">;
export type Search = (keywords: string[], country: string) => Promise<void>;

const COPY: Record<Tab | "bing", { about: string; hint: string; placeholder: string }> = {
  volumes: {
    about: "Search volume, cost per click, ad competition and related keywords for 50+ countries.",
    hint: "Separate up to 10 keywords with commas. Each one uses one lookup.",
    placeholder: "e.g. headless cms, static site generator",
  },
  bing: {
    about: "Weekly Bing search impressions for any keyword, from Bing Webmaster Tools.",
    hint: "Separate up to 10 keywords with commas. Needs your Bing key.",
    placeholder: "e.g. headless cms, static site generator",
  },
  ideas: {
    about: "Long-tail keyword ideas from Google, YouTube and DuckDuckGo autocomplete, synonym swaps and Bing.",
    hint: "Separate up to 3 seed keywords with commas. No lookups used. Autocomplete is unofficial, and may refuse requests for a while after many long runs.",
    placeholder: "e.g. headless cms",
  },
  trends: {
    about: "Three years of interest in a topic, from Wikipedia pageviews. Spot growth, decline and seasonality.",
    hint: "Enter one topic, or up to 3 with commas to compare them. The country picks which Wikipedia language to use.",
    placeholder: "e.g. solar panels",
  },
  questions: {
    about: "Questions people search for and post about a topic, from Google autocomplete, Stack Exchange and Hacker News.",
    hint: "Enter one topic. The country applies to the Google questions.",
    placeholder: "e.g. headless cms",
  },
  mysite: {
    about: "The searches your own site appears for, with clicks and position, from Google Search Console or Bing Webmaster Tools.",
    hint: "",
    placeholder: "",
  },
  plan: {
    about: "Your project's keywords grouped into topics, with the most promising first.",
    hint: "",
    placeholder: "",
  },
};

const form = $("searchForm");
const input = $<HTMLInputElement>("q");
const button = $<HTMLButtonElement>("searchBtn");

function renderCopy(): void {
  const mode = showingBingVolumes() ? "bing" : view.tab;
  const { about, hint, placeholder } = COPY[mode];
  const allowance = mode === "volumes" ? currentAllowance() : null;
  $("heroSub").textContent = about;
  $("searchHint").textContent = allowance ? `${hint} ${describeAllowance(allowance)}` : hint;
  input.placeholder = placeholder;
  const noSearch = view.tab === "mysite" || view.tab === "plan";
  for (const el of [form, $("searchHint"), $("options")]) el.hidden = noSearch;
}

export function initSearchForm(searches: Record<SearchTab, Search>): void {
  const samples = $<HTMLSelectElement>("samples-select");
  samples.addEventListener("change", () => {
    input.value = samples.value;
    samples.value = "";
    input.focus();
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const keywords = parseKeywords(input.value);
    if (isBusy() || !keywords.length || view.tab === "mysite" || view.tab === "plan") return;
    revealResults();
    void searches[view.tab](keywords, getCountry());
  });

  busyChanged.on((busy) => {
    button.disabled = busy;
    button.textContent = busy ? "Searching…" : "Search";
  });
  for (const event of [tabChanged, sourceChanged, allowanceChanged]) event.on(renderCopy);
  renderCopy();
}
