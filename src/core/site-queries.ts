import type { BingQueryRow } from "../sources/bing";
import type { Figures, FiguresWithCtr } from "./site-period";
import { sum } from "./sum";

/** One search a site appeared for, over the whole period. */
export interface QueryTotals extends FiguresWithCtr {
  query: string;
}

/** Bing returns one row per query per period; this folds them into one row per query. */
export function totalByQuery(rows: BingQueryRow[]): QueryTotals[] {
  const byQuery = new Map<string, { query: string; impressions: number; clicks: number; weighted: number }>();
  for (const r of rows) {
    const id = r.query.toLowerCase();
    const total = byQuery.get(id) ?? { query: r.query, impressions: 0, clicks: 0, weighted: 0 };
    total.impressions += r.impressions;
    total.clicks += r.clicks;
    total.weighted += r.avgImpressionPosition * r.impressions;
    byQuery.set(id, total);
  }
  return [...byQuery.values()].map(({ query, impressions, clicks, weighted }) => ({
    query,
    impressions,
    clicks,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions ? weighted / impressions : 0,
  }));
}

/** Searches or dates added together. The average position counts each by its impressions. */
export function siteFigures(parts: Figures[]): FiguresWithCtr {
  const [impressions, clicks] = [sum(parts, (p) => p.impressions), sum(parts, (p) => p.clicks)];
  return { impressions, clicks, ctr: impressions ? clicks / impressions : 0, position: impressions ? sum(parts, (p) => p.position * p.impressions) / impressions : 0 };
}

/** Impressions for each date Bing reports, in date order. */
export function impressionsByDate(rows: BingQueryRow[]): { date: string; impressions: number }[] {
  const byDate = new Map<string, number>();
  for (const { date, impressions } of rows) if (date) byDate.set(date, (byDate.get(date) ?? 0) + impressions);
  return [...byDate].map(([date, impressions]) => ({ date, impressions })).sort((a, b) => a.date.localeCompare(b.date));
}
