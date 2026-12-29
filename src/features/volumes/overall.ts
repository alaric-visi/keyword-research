// How views of the whole of Wikipedia changed over the year. When they fall, a topic whose
// views fell by the same amount isn't losing interest, so trends are shown against this.

import { isCancelled } from "../../core/http";
import { trendFigures } from "../../core/trend-figures";
import { getOverallViews } from "../../sources/wikipedia";
import { fmtPct } from "../../ui/format";

const known = new Map<string, number | null>();

/** Null when it isn't available, because a trend is still worth showing without it. */
export async function getOverallChange(lang: string, signal: AbortSignal): Promise<number | null> {
  const cached = known.get(lang);
  if (cached !== undefined) return cached;
  try {
    const months = await getOverallViews(lang, signal);
    const change = months.length ? trendFigures(months).change : null;
    known.set(lang, change);
    return change;
  } catch (err) {
    if (isCancelled(err)) throw err;
    return null;
  }
}

/** A sentence to put beside a year-on-year figure, or "". */
export const describeOverall = (change: number | null) => (change === null ? "" : ` Views of Wikipedia as a whole: ${fmtPct(change)} year on year.`);
