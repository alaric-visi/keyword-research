// Wikipedia search + Wikimedia Pageviews API: free, no key, CORS-enabled.
// Monthly article views are a stand-in for long-term interest and seasonality.

import { bingLanguage } from "../bing";
import { stripTags } from "../ui";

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

export async function searchArticles(q: string, lang: string, limit = 6): Promise<WikiArticle[]> {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: q,
    srlimit: String(limit),
    format: "json",
    origin: "*",
  });
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`);
  if (!res.ok) throw new Error(`Wikipedia search returned HTTP ${res.status}`);
  const body = (await res.json()) as { query?: { search?: { title: string; snippet: string }[] } };
  return (body.query?.search ?? []).map((r) => ({ title: r.title, snippet: stripTags(r.snippet) }));
}

const stamp = (d: Date) =>
  `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}00`;

/** Monthly views (people, not bots) for the last `months` complete months. */
export async function getMonthlyViews(title: string, lang: string, months = 36): Promise<MonthViews[]> {
  const now = new Date();
  const endMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); // last day of previous month
  const start = new Date(Date.UTC(endMonth.getUTCFullYear(), endMonth.getUTCMonth() - months + 1, 1));
  const article = encodeURIComponent(title.replace(/ /g, "_"));
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/${lang}.wikipedia/all-access/user/${article}/monthly/${stamp(start)}/${stamp(endMonth)}`;
  const res = await fetch(url);
  if (res.status === 404) return []; // No views recorded in this range.
  if (!res.ok) throw new Error(`Wikimedia pageviews returned HTTP ${res.status}`);
  const body = (await res.json()) as { items?: { timestamp: string; views: number }[] };
  return (body.items ?? []).map((i) => ({ month: `${i.timestamp.slice(0, 4)}-${i.timestamp.slice(4, 6)}`, views: i.views }));
}
