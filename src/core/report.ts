// A report on a project for its client, as blocks that can become a page.
// The visitor's notes and tags are never included, because they may not be meant for the client.

import type { Block } from "./brief";
import { INTENT_LABEL } from "./intent";
import { inWords, plural } from "./keywords";
import type { PlannedTopic, PlanFigures } from "./plan";
import { PART_LABEL, PARTS, type Part, type Weights } from "./priority";
import { viewTests, type SiteQuery } from "./site-opportunities";
import type { Figures } from "./site-period";

export interface ReportParts {
  project: string;
  date: string;
  /** The visitor's own opening words. A blank line starts a new paragraph. */
  intro: string;
  /** In order of priority. */
  topics: PlannedTopic[];
  /** How many topics to list. */
  limit: number;
  figures: PlanFigures;
  weights: Weights;
  /** Names a topic's country, or null when they are all the same. */
  countryOf: ((topic: PlannedTopic) => string) | null;
  /** The searches the client's site appears for, or null when they haven't been loaded. */
  site: { engine: string; site: string; dates: string; totals: Figures; searches: SiteQuery[]; comparison: { latest: string; earlier: string } | null } | null;
  show: { count: (n: number) => string; money: (n: number) => string; percent: (n: number) => string };
}

/** Enough to act on without filling pages. */
const MAX_SEARCHES = 10;

const heading = (text: string): Block => ({ kind: "heading", text });
const text = (value: string): Block => ({ kind: "text", text: value });
const orDash = (value: number | null, show: (n: number) => string) => (value === null ? "—" : show(value));

const PART_IN_WORDS: Record<Part, string> = {
  volume: "how many people search",
  cpc: "what advertisers pay for a click",
  intent: "how close searchers are to buying",
  trend: "whether interest is growing",
  difficulty: "how hard it is to rank",
  position: "where the site ranks now",
};

/** Columns nobody has figures for are left out, rather than shown as a column of dashes. */
function topicTable({ topics, limit, countryOf, show }: ReportParts): Block {
  const columns: { head: string; has?: (t: PlannedTopic) => boolean; cell: (t: PlannedTopic, i: number) => string }[] = [
    { head: "", cell: (_, i) => String(i + 1) },
    { head: "Topic", cell: (t) => (countryOf ? `${t.main.keyword} (${countryOf(t)})` : t.main.keyword) },
    { head: "Searches a month", cell: (t) => orDash(t.demand, show.count) },
    { head: "Cost per click", has: (t) => t.cpc !== null, cell: (t) => orDash(t.cpc, show.money) },
    { head: "Difficulty", has: (t) => t.difficulty !== null, cell: (t) => orDash(t.difficulty, String) },
    { head: "Trend", has: (t) => t.trend?.change != null, cell: (t) => orDash(t.trend?.change ?? null, show.percent) },
    { head: "Position", has: (t) => t.position !== null, cell: (t) => orDash(t.position, (n) => n.toFixed(1)) },
    { head: "Intent", has: (t) => t.intent !== null, cell: (t) => (t.intent ? INTENT_LABEL[t.intent] : "—") },
    { head: "Priority", has: (t) => t.priority.score !== null, cell: (t) => orDash(t.priority.score, (n) => String(Math.round(n))) },
  ];
  const listed = topics.slice(0, limit);
  const shown = columns.filter(({ has }) => !has || listed.some(has));
  return { kind: "table", head: shown.map((c) => c.head), rows: listed.map((t, i) => shown.map((c) => c.cell(t, i))) };
}

const busiest = (searches: SiteQuery[], of: (q: SiteQuery) => number) => [...searches].sort((a, b) => of(b) - of(a)).slice(0, MAX_SEARCHES);

function opportunities({ site, show }: ReportParts): Block[] {
  if (!site) return [];
  const is = viewTests(site.searches);
  const list = (about: string, found: SiteQuery[]): Block[] =>
    found.length
      ? [
          text(about),
          {
            kind: "table",
            head: ["Search", "Times shown", "Clicks", "Average position"],
            rows: busiest(found, (q) => q.impressions).map((q) => [q.query, show.count(q.impressions), show.count(q.clicks), q.position.toFixed(1)]),
          },
        ]
      : [];
  const reach = site.searches.filter(is.reach);
  const found = [
    ...list("Within reach. The site already appears for these searches, in positions 4 to 20, so improving the page could bring more visits.", reach),
    ...list("Seen but not clicked. These are on the first page, but get under half the site's usual share of clicks. A clearer title or description may help.", site.searches.filter((q) => is.clicks(q) && !is.reach(q))),
  ];
  return [heading("Opportunities"), ...(found.length ? found : [text("No searches stand out at the moment.")])];
}

function changes({ site, show }: ReportParts): Block[] {
  if (!site) return [];
  const { searches, comparison } = site;
  if (!comparison) return [heading("Recent changes"), text(`${site.engine} doesn't have enough earlier figures for this site to compare with yet.`)];
  const is = viewTests(searches);
  const describe = ({ change }: SiteQuery) => (change === null ? "New" : change === -1 ? "No longer listed" : show.percent(change));
  const list = (about: string, found: SiteQuery[]): Block[] =>
    found.length
      ? [text(about), { kind: "table", head: ["Search", "Times shown", "Change"], rows: busiest(found, (q) => q.recent).map((q) => [q.query, show.count(q.impressions), describe(q)]) }]
      : [];
  const found = [...list("Shown more often:", searches.filter(is.rising)), ...list("Shown less often:", searches.filter(is.falling))];
  return [
    heading("Recent changes"),
    text(`How often the site was shown in ${site.engine}, comparing ${comparison.latest} with ${comparison.earlier}.`),
    ...(found.length ? found : [text("No search changed by a fifth or more.")]),
  ];
}

function sources({ topics, limit, weights, site }: ReportParts): string[] {
  const listed = topics.slice(0, limit);
  const used = PARTS.filter((p) => weights[p] > 0 && listed.some((t) => t.priority.points[p] !== null));
  const has = (part: (t: PlannedTopic) => unknown) => listed.some((t) => part(t) != null);
  return [
    ...(used.length ? [`Priority is a score out of 100, based on ${inWords(used.map((p) => PART_IN_WORDS[p]))}.`] : []),
    "Searches a month are estimates. Similar wordings are counted once.",
    ...(has((t) => t.difficulty) ? [`${PART_LABEL.difficulty} runs from 0 (easy) to 100 (hard). It is DataForSEO's estimate, from the links to the pages that rank now, and not a Google figure.`] : []),
    ...(has((t) => t.trend?.change) ? ["Trend is the change over a year in views of a matching Wikipedia article. It shows interest in the subject, not searches."] : []),
    ...(has((t) => t.position) ? ["Position is the site's best average position in Google for the topic's keywords."] : []),
    ...(site ? [`Figures for ${site.site} are from ${site.engine === "Google" ? "Google Search Console" : "Bing Webmaster Tools"}, ${site.dates}.`] : []),
    ...(site?.engine === "Google" ? ["Google leaves rare searches out of its lists, so one that is no longer listed may still have been shown a few times."] : []),
  ];
}

export function buildReport(parts: ReportParts): Block[] {
  const { project, date, intro, topics, limit, figures, site, show } = parts;
  const keywords = topics.reduce((n, t) => n + t.keywords.length, 0);
  const listed = Math.min(limit, topics.length);
  return [
    { kind: "title", text: project },
    text(`Keyword report, ${date}`),
    ...intro.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map(text),
    heading("At a glance"),
    {
      kind: "list",
      items: [
        ...(figures.demand === null ? [] : [`${show.count(figures.demand)} searches a month across everything researched`]),
        `${plural(topics.length, "topic", undefined, show.count(topics.length))}, from ${plural(keywords, "keyword", undefined, show.count(keywords))}`,
        ...(site ? [`${site.site} had ${plural(site.totals.clicks, "click", undefined, show.count(site.totals.clicks))} from ${site.engine} and was shown ${plural(site.totals.impressions, "time", undefined, show.count(site.totals.impressions))}, ${site.dates}`] : []),
      ],
    },
    heading("Topics to work on first"),
    ...(listed < topics.length ? [text(`The top ${listed} of ${show.count(topics.length)} topics, most promising first.`)] : []),
    topicTable(parts),
    ...opportunities(parts),
    ...changes(parts),
    heading("About these figures"),
    { kind: "list", items: sources(parts) },
  ];
}
