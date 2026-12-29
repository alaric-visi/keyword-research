import type { BingWeek } from "../sources/bing";
import { sum } from "./sum";

/** Weekly averages for one keyword. Null when Bing has no data. */
export interface BingFigures {
  average: number | null;
  broadAverage: number | null;
  latest: number | null;
  /** Last 4 weeks against the 4 before, as a fraction (0.12 = +12%). */
  change: number | null;
}

/** `weeks` is in date order. */
export function bingFigures(weeks: BingWeek[]): BingFigures {
  if (!weeks.length) return { average: null, broadAverage: null, latest: null, change: null };
  const exact = (w: BingWeek) => w.impressions;
  const before = weeks.slice(-8, -4);
  const beforeTotal = sum(before, exact);
  return {
    average: sum(weeks, exact) / weeks.length,
    broadAverage: sum(weeks, (w) => w.broadImpressions) / weeks.length,
    latest: weeks[weeks.length - 1].impressions,
    change: before.length === 4 && beforeTotal > 0 ? sum(weeks.slice(-4), exact) / beforeTotal - 1 : null,
  };
}
