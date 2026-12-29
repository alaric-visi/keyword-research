// Three years of interest in a keyword's topic, for the demand strip. seodata.dev gives
// one figure per keyword, so the shape over time comes from the closest Wikipedia article.

import { getMonthlyViews, searchArticles, wikiLang, type MonthViews } from "../../sources/wikipedia";

export interface Interest {
  article: string;
  lang: string;
  months: MonthViews[];
}

const known = new Map<string, Interest | null>();

/** Null when no article matches, or the article has too few months to draw. */
export async function getInterest(keyword: string, country: string, signal: AbortSignal): Promise<Interest | null> {
  const lang = wikiLang(country);
  const id = `${lang}:${keyword.toLowerCase()}`;
  const cached = known.get(id);
  if (cached !== undefined) return cached;
  const [article] = await searchArticles(keyword, lang, signal, 1);
  const months = article ? await getMonthlyViews(article.title, lang, signal) : [];
  const interest = months.length > 1 ? { article: article.title, lang, months } : null;
  known.set(id, interest);
  return interest;
}
