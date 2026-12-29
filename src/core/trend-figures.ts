import type { MonthViews } from "../sources/wikipedia";
import { sum } from "./sum";

export interface TrendFigures {
  /** Mean monthly views over the last 12 months. */
  average: number;
  /** Last 12 months against the 12 before, or null without two full years. */
  change: number | null;
  peak: MonthViews;
  latest: MonthViews;
}

/** `data` is in date order and has at least one month. */
export function trendFigures(data: MonthViews[]): TrendFigures {
  const views = (months: MonthViews[]) => sum(months, (m) => m.views);
  const last12 = data.slice(-12);
  const prev12 = data.slice(-24, -12);
  return {
    average: views(last12) / last12.length,
    change: prev12.length === 12 && views(prev12) > 0 ? views(last12) / views(prev12) - 1 : null,
    peak: data.reduce((p, x) => (x.views > p.views ? x : p)),
    latest: data[data.length - 1],
  };
}

export interface SeasonMonth {
  /** Mean views in this month of the year. */
  average: number;
  /** Against the mean of all twelve, e.g. 0.2 for 20% above. */
  change: number;
}

/** January to December, or null unless every month of the year has data. */
export function seasonality(data: MonthViews[]): SeasonMonth[] | null {
  const averages = Array.from({ length: 12 }, (_, i) => {
    const months = data.filter((d) => Number(d.month.slice(5, 7)) === i + 1);
    return sum(months, (m) => m.views) / months.length;
  });
  const typical = sum(averages, (v) => v) / 12;
  // An empty month makes this NaN, and an article nobody read makes it 0.
  return typical > 0 ? averages.map((average) => ({ average, change: average / typical - 1 })) : null;
}
