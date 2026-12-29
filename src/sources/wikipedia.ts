// Wikipedia search + Wikimedia Pageviews API: free, no key, CORS-enabled.
// Monthly article views are a stand-in for long-term interest and seasonality.

import { isNumber, isRecord, isText, records } from "../core/guards";
import { request } from "../core/http";
import { bingLanguage } from "./bing";
import { stripTags } from "./html-text";

export interface WikiArticle {
  title: string;
  snippet: string;
}

export interface MonthViews {
  /** yyyy-mm */
  month: string;
  views: number;
}

/** Wikipedia edition for a country, e.g. de -> "de", br -> "pt", no -> "no". */
export function wikiLang(country: string): string {
  const lang = bingLanguage(country).split("-")[0].toLowerCase();
  return lang === "nb" ? "no" : lang;
}

export const articleUrl = (title: string, lang: string) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

export async function searchArticles(q: string, lang: string, signal?: AbortSignal, limit = 6): Promise<WikiArticle[]> {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: q,
    srlimit: String(limit),
    format: "json",
    origin: "*",
  });
  const res = await request(`https://${lang}.wikipedia.org/w/api.php?${params}`, { service: "Wikipedia", retries: 1, signal });
  if (!res.ok) throw new Error(`Wikipedia search returned HTTP ${res.status}`);
  const query = isRecord(res.json) && isRecord(res.json.query) ? res.json.query : {};
  return records(query.search).flatMap((r) => (isText(r.title) ? [{ title: r.title, snippet: stripTags(String(r.snippet ?? "")) }] : []));
}

const MONTHS = 36;

const stamp = (d: Date) =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}00`;

/** Monthly views (people, not bots) for the last 36 complete months. */
async function monthlyViews(of: string, signal?: AbortSignal): Promise<MonthViews[]> {
  const now = new Date();
  const endMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); // last day of previous month
  const start = new Date(Date.UTC(endMonth.getUTCFullYear(), endMonth.getUTCMonth() - MONTHS + 1, 1));
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/${of}/monthly/${stamp(start)}/${stamp(endMonth)}`;
  const res = await request(url, { service: "Wikimedia", retries: 1, signal });
  if (res.status === 404) return []; // No views recorded in this range.
  if (!res.ok) throw new Error(`Wikimedia pageviews returned HTTP ${res.status}`);
  return records(isRecord(res.json) ? res.json.items : null).flatMap((i) =>
    isText(i.timestamp) && isNumber(i.views) ? [{ month: `${i.timestamp.slice(0, 4)}-${i.timestamp.slice(4, 6)}`, views: i.views }] : [],
  );
}

export const getMonthlyViews = (title: string, lang: string, signal?: AbortSignal) =>
  monthlyViews(`per-article/${lang}.wikipedia/all-access/user/${encodeURIComponent(title.replace(/ /g, "_"))}`, signal);

/** Every article in a language added together. */
export const getOverallViews = (lang: string, signal?: AbortSignal) => monthlyViews(`aggregate/${lang}.wikipedia/all-access/user`, signal);
