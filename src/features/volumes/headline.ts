// The chosen keyword at the top of the Volumes tab: its name, its figures and its demand strip.

import { countryName } from "../../core/countries";
import type { BingWeek } from "../../sources/bing";
import { articleUrl } from "../../sources/wikipedia";
import { createStrip } from "../../ui/demand-strip";
import { $, h } from "../../ui/dom";
import { fmtDate, monthLabel } from "../../ui/format";
import { showHeadline, type Figure } from "../../ui/headline";
import { getInterest } from "./interest";

export interface Headline {
  id: string;
  keyword: string;
  country: string;
  /** The first is shown largest. */
  figures: Figure[];
}

const strip = createStrip("volumeStrip");

/** What the strip is showing or loading, so redrawing the list doesn't load it again. */
let stripOf = "";
let loading = new AbortController();

function render({ keyword, country, figures }: Headline): void {
  $("headline").hidden = false;
  showHeadline("headline", keyword, [...figures, { label: "Country", value: countryName(country) }]);
}

/** Starts a new strip, unless `id` is the one already there. */
function newStrip(id: string): AbortSignal | null {
  if (stripOf === id) return null;
  stripOf = id;
  loading.abort();
  loading = new AbortController();
  return loading.signal;
}

async function loadInterest(keyword: string, country: string, signal: AbortSignal): Promise<void> {
  strip.showMessage("Loading topic interest…", true);
  try {
    const interest = await getInterest(keyword, country, signal);
    if (signal.aborted) return;
    if (!interest) return strip.showMessage(`No Wikipedia article matches “${keyword}”, so there is no interest over time to show.`);
    const { article, lang, months } = interest;
    strip.show(
      { points: months.map((m) => ({ label: monthLabel(m.month), value: m.views })), unit: "views", period: "month" },
      "Interest in the topic, from views of the closest Wikipedia article: ",
      h("a", { href: articleUrl(article, lang), target: "_blank", rel: "noopener", textContent: article }),
      ". Not search volume.",
    );
  } catch {
    if (signal.aborted) return;
    stripOf = ""; // Choosing the keyword again tries again.
    strip.showMessage("Couldn't load topic interest from Wikipedia.");
  }
}

/** For a seodata.dev keyword. */
export function showTopicHeadline(headline: Headline): void {
  render(headline);
  const signal = newStrip(`topic:${headline.id}`);
  if (signal) void loadInterest(headline.keyword, headline.country, signal);
}

/** For a Bing keyword, which comes with its own weekly figures. */
export function showWeeklyHeadline(headline: Headline, weeks: BingWeek[], fetchedAt: string): void {
  render(headline);
  if (!newStrip(`weekly:${headline.id}:${fetchedAt}`)) return;
  if (weeks.length < 2) return strip.showMessage("Bing has no weekly figures for this keyword.");
  strip.show(
    { points: weeks.map((w) => ({ label: fmtDate.format(new Date(w.date)), value: w.impressions })), unit: "impressions", period: "week" },
    "Weekly Bing search impressions for this exact keyword.",
  );
}

export function hideHeadline(): void {
  newStrip("");
  $("headline").hidden = true;
}

/** After a keyword in a table is chosen: keeps the focus there, though the table was redrawn, and brings the headline into view. */
export function revealHeadline(section: string): void {
  document.querySelector<HTMLElement>(`#${section} .kw[aria-pressed=true]`)?.focus({ preventScroll: true });
  if ($("headline").getBoundingClientRect().top < 0) $("headline").scrollIntoView({ block: "start" });
}
