// Searches where two or more of a site's own pages each get a real share of the impressions.
// Often that's harmless, so these are worth checking rather than wrong.

import type { Figures, QueryPageFigures } from "./site-period";
import { sum } from "./sum";

/** A page counts when it has at least this share of the search's impressions, and this many. */
export const MIN_SHARE = 0.1;
export const MIN_IMPRESSIONS = 10;

export interface CompetingPage extends Figures {
  page: string;
  /** Of the search's impressions across all the site's pages, from 0 to 1. */
  share: number;
}

export interface CompetingSearch {
  query: string;
  clicks: number;
  impressions: number;
  /** Most impressions first. */
  pages: CompetingPage[];
}

/** Google counts links to parts of a page ("/guide#prices") separately, but they are one page. */
const withoutPart = (page: string) => page.split("#")[0];

export function competingPages(rows: QueryPageFigures[]): CompetingSearch[] {
  const searches = new Map<string, Map<string, Figures>>();
  for (const { query, page, clicks, impressions, position } of rows) {
    const pages = searches.get(query) ?? new Map<string, Figures>();
    const address = withoutPart(page);
    const known = pages.get(address) ?? { clicks: 0, impressions: 0, position: 0 };
    const total = known.impressions + impressions;
    pages.set(address, {
      clicks: known.clicks + clicks,
      impressions: total,
      position: total ? (known.position * known.impressions + position * impressions) / total : 0,
    });
    searches.set(query, pages);
  }
  return [...searches].flatMap(([query, found]) => {
    const all = [...found.values()];
    const impressions = sum(all, (p) => p.impressions);
    const pages = [...found]
      .map(([page, figures]) => ({ page, ...figures, share: impressions ? figures.impressions / impressions : 0 }))
      .filter((p) => p.share >= MIN_SHARE && p.impressions >= MIN_IMPRESSIONS)
      .sort((a, b) => b.impressions - a.impressions);
    return pages.length < 2 ? [] : [{ query, clicks: sum(all, (p) => p.clicks), impressions, pages }];
  });
}
