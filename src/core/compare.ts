// Lining up several topics' monthly views so they can share one chart and one axis.

import type { MonthViews } from "../sources/wikipedia";

export interface Comparison {
  /** yyyy-mm, in order: every month from the first any topic has to the last. */
  months: string[];
  /** For each topic, its views in each month, or null where there is no record. */
  views: (number | null)[][];
}

export function lineUp(topics: MonthViews[][]): Comparison {
  const byMonth = topics.map((data) => new Map(data.map((d) => [d.month, d.views])));
  const months = [...new Set(topics.flatMap((data) => data.map((d) => d.month)))].sort();
  return { months, views: byMonth.map((views) => months.map((m) => views.get(m) ?? null)) };
}

/** Each month as a percentage of the topic's own busiest, so topics of any size can be compared by shape. */
export function shareOfPeak(views: (number | null)[]): (number | null)[] {
  const peak = Math.max(...views.map((v) => v ?? 0));
  return views.map((v) => (v === null || !peak ? v : (v / peak) * 100));
}

/** Round numbers from 0 to at least `max`, for an axis with about four steps. */
export function axisTicks(max: number): number[] {
  if (!(max > 0)) return [0, 1];
  const rough = max / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((n) => n * size).find((n) => n >= rough)!);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
