// Finding the searches worth working on among those a site already appears for.

import type { BingQueryRow } from "../sources/bing";
import { normalise } from "./keywords";
import type { PageFigures } from "./site-period";
import { siteFigures, totalByQuery, type QueryTotals } from "./site-queries";

export interface SiteQuery extends QueryTotals {
  /** Impressions in the latest dates against those before, or null if there were none before. */
  change: number | null;
  /** Impressions in both periods together, so tiny numbers can be ignored. 0 when the change isn't known. */
  recent: number;
}

/** How many dates are compared, or 0 when there are too few. */
export const datesCompared = (rows: BingQueryRow[]) => Math.min(4, Math.floor(new Set(rows.flatMap((r) => r.date || [])).size / 2));

export function siteQueries(rows: BingQueryRow[]): SiteQuery[] {
  const dates = [...new Set(rows.flatMap((r) => r.date || []))].sort();
  const n = datesCompared(rows);
  const latest = new Set(n ? dates.slice(-n) : []);
  const before = new Set(n ? dates.slice(-2 * n, -n) : []);
  const totals = new Map<string, [number, number]>();
  for (const { query, date, impressions } of rows) {
    const total = totals.get(query.toLowerCase()) ?? [0, 0];
    if (before.has(date)) total[0] += impressions;
    if (latest.has(date)) total[1] += impressions;
    totals.set(query.toLowerCase(), total);
  }
  return totalByQuery(rows).map((q) => {
    const [was, now] = totals.get(q.query.toLowerCase())!;
    return { ...q, change: was ? now / was - 1 : null, recent: was + now };
  });
}


/** Fewer impressions than this say nothing about a change. */
const MIN_RECENT = 20;

/** One period's totals, perhaps cut short. */
export interface Totals<T> {
  rows: T[];
  more: boolean;
}

/**
 * The same for totals that have already been added up. An item missing from a list
 * that was cut short may only be further down, so it isn't called new or lost.
 */
export function compareTotals<T extends QueryTotals | PageFigures>(now: Totals<T>, before: Totals<T>, idOf: (item: T) => string): (T & Pick<SiteQuery, "change" | "recent">)[] {
  const earlier = new Map(before.rows.map((item) => [idOf(item), item]));
  const compared = now.rows.map((item) => {
    const was = earlier.get(idOf(item))?.impressions;
    earlier.delete(idOf(item));
    if (was === undefined && before.more) return { ...item, change: null, recent: 0 };
    return { ...item, change: was ? item.impressions / was - 1 : null, recent: (was ?? 0) + item.impressions };
  });
  if (now.more) return compared;
  const lost = [...earlier.values()].filter((item) => item.impressions >= MIN_RECENT);
  return [...compared, ...lost.map((item) => ({ ...item, impressions: 0, clicks: 0, ctr: 0, position: 0, change: -1, recent: item.impressions }))];
}

export const VIEWS = ["all", "reach", "clicks", "rising", "falling"] as const;
export type SiteView = (typeof VIEWS)[number];

const BIG_CHANGE = 0.2;

/** A test for each view. "Few clicks" compares searches with this site's own page-one average. */
export function viewTests(queries: SiteQuery[]): Record<SiteView, (q: SiteQuery) => boolean> {
  const onPageOne = (q: SiteQuery) => q.position > 0 && q.position <= 10;
  const usualCtr = siteFigures(queries.filter(onPageOne)).ctr;
  const impressions = queries.map((q) => q.impressions).sort((a, b) => a - b);
  const typical = impressions[Math.floor(impressions.length / 2)] ?? 0;
  return {
    all: () => true,
    reach: (q) => q.position >= 4 && q.position <= 20,
    clicks: (q) => onPageOne(q) && q.impressions >= typical && q.ctr < usualCtr / 2,
    rising: (q) => q.recent >= MIN_RECENT && (q.change === null || q.change >= BIG_CHANGE),
    falling: (q) => q.recent >= MIN_RECENT && q.change !== null && q.change <= -BIG_CHANGE,
  };
}

const squash = (text: string) => text.toLowerCase().replace(/[\s\-_.'’]/g, "");

/** A first guess at the brand: "example" for https://www.example.co.uk/ or Google's sc-domain:example.co.uk. */
export function brandFromSite(site: string): string {
  const parts = site.replace(/^sc-domain:|^\w+:\/+/, "").split("/")[0].replace(/^www\./, "").split(".");
  return (parts.length > 2 && !/^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) ? parts[parts.length - 2] : parts[0]).replace(/-/g, " ");
}

/** Spaces and hyphens are ignored, so "acme tools" also finds "acmetools". */
export function brandTest(brandWords: string): (query: string) => boolean {
  const brands = brandWords.split(",").map(normalise).map(squash).filter(Boolean);
  return (query) => brands.some((b) => squash(query).includes(b));
}
