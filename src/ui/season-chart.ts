// Twelve bars showing which months of the year are busy, the busier the stronger.

import type { SeasonMonth } from "../core/trend-figures";
import { h } from "./dom";
import { fmtInt, fmtPct } from "./format";
import { rampColour } from "./ramp";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Room above the tallest bar for its label. */
const LABEL = 22;
/** Below this difference between the busiest and quietest months, naming them would mislead. */
const STEADY = 0.1;

const busiestOf = (season: SeasonMonth[]) => season.reduce((best, m, i) => (m.average > season[best].average ? i : best), 0);
const quietestOf = (season: SeasonMonth[]) => season.reduce((best, m, i) => (m.average < season[best].average ? i : best), 0);

const isSteady = (season: SeasonMonth[]) => season[busiestOf(season)].change - season[quietestOf(season)].change < STEADY;

export const busiestMonth = (season: SeasonMonth[] | null) => (!season ? "—" : isSteady(season) ? "No clear peak" : MONTHS[busiestOf(season)]);

export function describeSeason(season: SeasonMonth[] | null): string {
  if (!season) return "This needs at least a full year of views.";
  if (isSteady(season)) return "Fairly steady through the year.";
  const [busy, quiet] = [busiestOf(season), quietestOf(season)];
  return `On average, busiest in ${MONTHS[busy]} (${fmtPct(season[busy].change)}) and quietest in ${MONTHS[quiet]} (${fmtPct(season[quiet].change)}), compared with a typical month.`;
}

export function drawSeason(list: HTMLElement, season: SeasonMonth[] | null): void {
  list.hidden = !season;
  if (!season) return;
  const [busy, quiet] = [busiestOf(season), quietestOf(season)];
  const [max, min] = [season[busy].average, season[quiet].average];
  list.replaceChildren(
    ...season.map(({ average, change }, i) => {
      const bar = h("span", { className: "season-fill" });
      bar.style.height = `calc((100% - ${LABEL}px) * ${(average / max).toFixed(3)})`;
      bar.style.background = rampColour(max > min ? (average - min) / (max - min) : 0.5);
      const name = MONTHS[i];
      return h(
        "li",
        { className: i === busy || i === quiet ? "extreme" : "", title: `${name}: ${fmtInt.format(Math.round(average))} views on average` },
        h("span", { className: "sr-only", textContent: `${name}: ${fmtInt.format(Math.round(average))} views on average, ${fmtPct(change)} against a typical month` }),
        h("span", { className: "season-plot", ariaHidden: "true" }, h("span", { className: "season-change", textContent: fmtPct(change) }), bar),
        h("span", { className: "season-month", ariaHidden: "true" }, name[0], h("span", { textContent: name.slice(1, 3) })),
      );
    }),
  );
}
