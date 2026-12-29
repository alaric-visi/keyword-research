// A content brief for one topic, as blocks that can become Markdown or a page.

import { plural } from "./keywords";
import { INTENT_LABEL } from "./intent";
import { intentOf, type PlannedTopic } from "./plan";
import type { QuestionGroup } from "./question-groups";

export type Block =
  | { kind: "title" | "heading" | "text"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] };

export interface BriefParts {
  topic: PlannedTopic;
  project: string;
  country: string;
  date: string;
  /** Null when they couldn't be loaded. */
  questions: QuestionGroup[] | null;
  /** A sentence about the year, or null when there is no article to measure. */
  season: string | null;
  notes: string;
  show: { count: (n: number) => string; money: (n: number) => string; percent: (n: number) => string };
}

const heading = (text: string): Block => ({ kind: "heading", text });
const text = (value: string): Block => ({ kind: "text", text: value });

export function buildBrief({ topic, project, country, date, questions, season, notes, show }: BriefParts): Block[] {
  const { main, groups, keywords, demand, cpc, intent, trend, difficulty, priority } = topic;
  const orUnknown = (value: number | null, format: (n: number) => string) => (value === null ? "Not known" : format(value));
  const remarks = [notes, ...keywords.filter((r) => r.note).map((r) => `${r.keyword}: ${r.note}`)].filter(Boolean);
  const cells = (row: PlannedTopic["main"], name: string) => {
    const wants = intentOf(row);
    return [name, orUnknown(row.volume, show.count), orUnknown(row.cpc, show.money), wants ? INTENT_LABEL[wants] : "Unclear"];
  };
  return [
    { kind: "title", text: main.keyword },
    text(`Content brief for ${project}, ${date}`),
    {
      kind: "list",
      items: [
        `Main keyword: ${main.keyword}`,
        `Country: ${country}`,
        `Search intent: ${intent ? INTENT_LABEL[intent] : "Unclear"}`,
        `Total demand: ${demand === null ? "Not known" : `${show.count(demand)} searches a month, counting near-duplicates once`}`,
        `Cost per click: ${orUnknown(cpc, show.money)}`,
        ...(difficulty === null ? [] : [`Ranking difficulty: ${difficulty} out of 100 (DataForSEO's estimate; higher is harder)`]),
        `Priority: ${priority.score === null ? "Not known" : `${Math.round(priority.score)} out of 100`}`,
      ],
    },
    heading("Keywords to cover"),
    {
      kind: "table",
      head: ["Keyword", "Monthly searches", "CPC", "Intent"],
      rows: groups.flatMap(({ main: first, others }) => [cells(first, first.keyword), ...others.map((r) => cells(r, `${r.keyword} (same search as “${first.keyword}”)`))]),
    },
    heading("Questions to answer"),
    ...(questions === null
      ? [text("The questions couldn't be loaded.")]
      : questions.length
        ? questions.flatMap((g): Block[] => [text(`${g.word} (${plural(g.questions.length, "question")})`), { kind: "list", items: g.questions }])
        : [text("Autocomplete has no questions about this topic.")]),
    heading("Interest through the year"),
    text(season ?? "No Wikipedia article matches this topic, so there is nothing to measure."),
    ...(trend?.article && trend.change !== null ? [text(`Year on year: ${show.percent(trend.change)}, from views of the Wikipedia article “${trend.article}”.${trend.overall === null ? "" : ` Wikipedia as a whole: ${show.percent(trend.overall)}.`}`)] : []),
    ...(remarks.length ? [heading("Notes"), { kind: "list", items: remarks } as Block] : []),
  ];
}

/** Keywords come from other sites, so signs that mean something in Markdown are escaped. */
const escape = (value: string) => value.replace(/[\\`*_[\]<>|#]/g, "\\$&").replace(/\s*\n\s*/g, " ");
const tableRow = (cells: string[]) => `| ${cells.map(escape).join(" | ")} |`;

export function toMarkdown(blocks: Block[]): string {
  const parts = blocks.map((b) => {
    if (b.kind === "table") return [tableRow(b.head), `|${b.head.map(() => " --- |").join("")}`, ...b.rows.map(tableRow)].join("\n");
    if (b.kind === "list") return b.items.map((item) => `- ${escape(item)}`).join("\n");
    return `${{ title: "# ", heading: "## ", text: "" }[b.kind]}${escape(b.text)}`;
  });
  return `${parts.join("\n\n")}\n`;
}
