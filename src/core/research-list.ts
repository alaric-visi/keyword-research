// The two saved research lists: seodata.dev rows and Bing rows.

import type { BingWeek } from "../sources/bing";
import { isDate, isNumber, isRecord, isText, records, texts } from "./guards";
import { isIntent, type Intent } from "./intent";
import { rowId } from "./keywords";

/** Interest in a keyword's topic, year on year. */
export interface Trend {
  /** Null when there is no figure, or the visitor said the article is the wrong one. */
  change: number | null;
  /** The Wikipedia article measured, or null if none matched. */
  article: string | null;
  lang: string;
  /** The same for Wikipedia as a whole. Null if it wasn't available. */
  overall: number | null;
}

/** How hard it is to rank for a keyword. */
export interface Difficulty {
  /** From 0 (easy) to 100 (hard), or null when DataForSEO has no figure. */
  score: number | null;
  checkedAt: string;
}

/** A seodata.dev research-list row. */
export interface Row {
  id: string;
  keyword: string;
  country: string;
  /** Null until it has been looked up or imported. */
  volume: number | null;
  cpc: number | null;
  /** Only present once the keyword itself has been looked up. */
  competition: number | null;
  /** How closely a related keyword matches the keyword it was found from. */
  overlap: number | null;
  source: "seed" | "similar";
  parents: string[];
  expanded: boolean;
  /** When seodata.dev collected the figures. Missing on rows saved by older versions. */
  cachedAt?: string;
  /** seodata.dev was asked and has nothing, so asking again would waste a lookup. */
  noData?: boolean;
  tags: string[];
  note: string;
  /** Only when the visitor has chosen one. */
  intent: Intent | null;
  trend?: Trend;
  difficulty?: Difficulty;
}

/** A keyword with nothing known about it yet. */
export const newRow = (keyword: string, country: string, source: Row["source"] = "seed"): Row => ({
  id: rowId(keyword, country), keyword, country, volume: null, cpc: null, competition: null, overlap: null, source, parents: [], expanded: false, tags: [], note: "", intent: null,
});

export const isWaiting = (row: Row) => row.volume === null && !row.noData;

/** A Bing Webmaster Tools GetKeywordStats row. */
export interface BingRow {
  id: string;
  keyword: string;
  country: string;
  language: string;
  weeks: BingWeek[];
  fetchedAt: string;
}

function readTrend(v: unknown): Trend | undefined {
  if (!isRecord(v) || !isText(v.lang) || !/^[a-z-]{2,12}$/.test(v.lang)) return undefined; // It becomes part of a web address.
  return { change: isNumber(v.change) ? v.change : null, overall: isNumber(v.overall) && v.overall > -1 ? v.overall : null, article: isText(v.article) ? v.article : null, lang: v.lang };
}

function readDifficulty(v: unknown): Difficulty | undefined {
  if (!isRecord(v) || !isDate(v.checkedAt)) return undefined;
  return { score: isNumber(v.score) && v.score >= 0 && v.score <= 100 ? v.score : null, checkedAt: v.checkedAt };
}

export function readRow(v: unknown): Row | null {
  if (!isRecord(v) || !isText(v.id) || !isText(v.keyword) || !isText(v.country) || !(v.volume === null || isNumber(v.volume))) return null;
  return {
    id: v.id,
    keyword: v.keyword,
    country: v.country,
    volume: v.volume,
    cpc: isNumber(v.cpc) ? v.cpc : null,
    competition: isNumber(v.competition) ? v.competition : null,
    overlap: isNumber(v.overlap) ? v.overlap : null,
    source: v.source === "seed" ? "seed" : "similar",
    parents: texts(v.parents),
    expanded: v.expanded === true,
    cachedAt: isDate(v.cachedAt) ? v.cachedAt : undefined,
    noData: v.noData === true,
    tags: texts(v.tags),
    note: isText(v.note) ? v.note : "",
    intent: isIntent(v.intent) ? v.intent : null,
    trend: readTrend(v.trend),
    difficulty: readDifficulty(v.difficulty),
  };
}

export function readBingRow(v: unknown): BingRow | null {
  if (!isRecord(v) || !isText(v.id) || !isText(v.keyword) || !isText(v.country) || !Array.isArray(v.weeks)) return null;
  return {
    id: v.id,
    keyword: v.keyword,
    country: v.country,
    language: isText(v.language) ? v.language : "",
    weeks: records(v.weeks).flatMap((w) =>
      isDate(w.date) && isNumber(w.impressions) && isNumber(w.broadImpressions)
        ? [{ date: w.date, impressions: w.impressions, broadImpressions: w.broadImpressions }]
        : [],
    ),
    fetchedAt: isDate(v.fetchedAt) ? v.fetchedAt : "",
  };
}
