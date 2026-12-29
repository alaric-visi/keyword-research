// Reading pasted text and CSV files from other keyword tools.

import { COUNTRIES } from "./countries";
import { isIntent, type Intent } from "./intent";
import { normalise, plural } from "./keywords";

/** Null where the file doesn't say. */
export interface ImportedKeyword {
  keyword: string;
  country: string | null;
  volume: number | null;
  cpc: number | null;
  competition: number | null;
  tags: string[];
  note: string;
  intent: Intent | null;
}

export interface Import {
  keywords: ImportedKeyword[];
  duplicates: number;
  /** Which figures came with the keywords, e.g. ["volume", "CPC"]. */
  found: string[];
  notes: string[];
}

/** More than this would fill the browser's storage and slow the tables down. */
export const MAX_IMPORT = 2000;

const COLUMNS = {
  keyword: /^(keywords?|query|queries|top queries|search terms?|search|idea|phrase)$/,
  country: /^(country|country code|location)$/,
  volume: /^((avg\.? )?monthly searches|(monthly |search )*volume|searches)$/,
  cpc: /^(avg\.? )?(cpc|cost per click)( \(?usd\)?)?$/,
  currency: /^currency( code)?$/,
  competition: /^(ad )?competition$|^competitive density$/,
  tags: /^tags?$/,
  note: /^notes?$/,
  intent: /^(search )?intents?$/,
  /** In this app's own export: "rules" marks a guess, which needn't be kept. */
  chosenBy: /^intent chosen by$/,
};
type ColumnName = keyof typeof COLUMNS;

/** Splits delimited text into cells, allowing for quotes. */
function parseCells(text: string): string[][] {
  const start = text.split(/\r?\n/, 12).join("\n").replace(/"[^"]*"/g, "");
  const uses = (d: string) => start.split(d).length;
  // The commonest one outside quotes. In a tie, a tab is the surest sign.
  const delimiter = ["\t", ";", ","].reduce((best, d) => (uses(d) > uses(best) ? d : best));
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    // Exports put ' before text that a spreadsheet might run as a formula.
    rows[rows.length - 1].push(cell.replace(/^'(?=[=+\-@])/, "").trim());
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) [quoted, cell] = [true, ""];
    else if (c === delimiter) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push([]);
    } else cell += c;
  }
  endCell();
  return rows.filter((row) => row.some(Boolean));
}

/** "1,300", "$7.83" and "7,83 €" are numbers; a range such as "1K – 10K" isn't. */
export function readNumber(text = ""): number | null {
  const plain = text.replace(/[\s$£€]|USD/gi, "");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain)) return Number(plain.replace(/,/g, ""));
  if (/^\d{1,3}(\.\d{3}){2,}$/.test(plain)) return Number(plain.replace(/\./g, ""));
  if (/^\d+,\d{1,2}$/.test(plain)) return Number(plain.replace(",", "."));
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}

/** Some tools put a title and dates above the headings, so the first few lines are tried. */
function findHeadings(rows: string[][]): { line: number; at: Partial<Record<ColumnName, number>> } | null {
  for (const [line, row] of rows.slice(0, 5).entries()) {
    const names = row.map((cell) => cell.replace(/^\uFEFF/, "").replace(/_/g, " ").toLowerCase());
    const at: Partial<Record<ColumnName, number>> = {};
    for (const [column, name] of Object.entries(COLUMNS)) {
      const i = names.findIndex((n) => name.test(n));
      if (i >= 0) at[column as ColumnName] = i;
    }
    // On its own, a word such as "search" is more likely to be a keyword than a heading.
    const sure = Object.keys(at).length > 1 || (row.length > 1 && rows.length > line + 1);
    if (at.keyword !== undefined && (sure || /^(keywords?|queries|top queries)$/.test(names[at.keyword]))) return { line, at };
  }
  return null;
}

const blank = { country: null, volume: null, cpc: null, competition: null, tags: [], note: "", intent: null };

function readTable(rows: string[][], at: Partial<Record<ColumnName, number>>, notes: string[]): ImportedKeyword[] {
  let foreign = "";
  const keywords = rows.map((row) => {
    const cell = (name: ColumnName) => row[at[name] ?? -1] ?? "";
    const currency = cell("currency").toUpperCase();
    if (currency && currency !== "USD") foreign = currency;
    const country = cell("country").toLowerCase();
    const competition = readNumber(cell("competition"));
    const intents = cell("intent").toLowerCase().split(/[,;]\s*/);
    const volume = readNumber(cell("volume"));
    return {
      keyword: normalise(cell("keyword")),
      country: COUNTRIES.find((c) => c.code === country || c.name.toLowerCase() === country)?.code ?? null,
      volume: volume === null ? null : Math.round(volume),
      cpc: foreign ? null : readNumber(cell("cpc")),
      competition: competition !== null && competition <= 1 ? competition : null,
      tags: cell("tags").split(/[,;]/).map(normalise).filter(Boolean),
      note: cell("note"),
      intent: cell("chosenBy") === "rules" ? null : (intents.find(isIntent) ?? null),
    };
  });
  if (foreign && at.cpc !== undefined) notes.push(`CPC was left out because it's in ${foreign}, and this app works in US dollars.`);
  if (at.volume !== undefined && keywords.some((k, i) => k.volume === null && rows[i][at.volume!])) notes.push("Some volumes are ranges rather than numbers, so they were left out.");
  return keywords;
}

/** Without headings, every cell is a keyword, except the figures beside one. */
const readPlain = (rows: string[][]): ImportedKeyword[] =>
  rows.flatMap((row) => row.filter((cell) => row.length === 1 || readNumber(cell) === null).map((cell) => ({ ...blank, keyword: normalise(cell) })));

export function readImport(text: string): Import {
  const rows = parseCells(text.replace(/^\uFEFF/, ""));
  const headings = findHeadings(rows);
  const notes: string[] = [];
  const all = (headings ? readTable(rows.slice(headings.line + 1), headings.at, notes) : readPlain(rows)).filter((k) => k.keyword);
  if (!headings && rows.length > 1 && rows.every((r) => r.length > 1)) notes.push("No keyword column was recognised, so every cell was read as a keyword.");
  const unique = new Map<string, ImportedKeyword>();
  for (const k of all) {
    const id = `${k.country ?? ""}:${k.keyword.toLowerCase()}`;
    if (!unique.has(id)) unique.set(id, k);
  }
  const keywords = [...unique.values()].slice(0, MAX_IMPORT);
  if (unique.size > MAX_IMPORT) notes.push(`Only the first ${MAX_IMPORT.toLocaleString("en-US")} are used; ${plural(unique.size - MAX_IMPORT, "keyword was", "keywords were")} left out.`);
  const found = (["volume", "cpc", "competition"] as const).filter((name) => keywords.some((k) => k[name] !== null)).map((name) => ({ volume: "volume", cpc: "CPC", competition: "ad competition" })[name]);
  return { keywords, duplicates: all.length - unique.size, found, notes };
}
