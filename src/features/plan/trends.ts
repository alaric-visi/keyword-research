// Fetching the year-on-year interest that feeds the priority score. Free, from Wikipedia.

import { plural } from "../../core/keywords";
import { mapLimit } from "../../core/map-limit";
import type { PlannedTopic } from "../../core/plan";
import { trendFigures } from "../../core/trend-figures";
import { subjectOf } from "../../core/words";
import { wikiLang } from "../../sources/wikipedia";
import { setFailure, setStatus, whileBusy } from "../../ui/status";
import { rows, saveRows } from "../projects/lists";
import { getInterest } from "../volumes/interest";
import { getOverallChange } from "../volumes/overall";

const PARALLEL = 3;
export const MAX_TRENDS = 25;

/** Saves the result on each topic's main keyword. */
export async function checkTrends(topics: PlannedTopic[]): Promise<void> {
  let done = 0;
  try {
    await whileBusy(async (signal) => {
      for (const lang of new Set(topics.map(({ main }) => wikiLang(main.country)))) await getOverallChange(lang, signal);
      await mapLimit(topics, PARALLEL, async ({ main }) => {
        const lang = wikiLang(main.country);
        const overall = await getOverallChange(lang, signal);
        const interest = await getInterest(subjectOf(main.keyword), main.country, signal);
        const row = rows.get(main.id);
        if (row) row.trend = { change: interest && trendFigures(interest.months).change, overall, article: interest?.article ?? null, lang };
        setStatus(`Checking trends… ${++done} of ${topics.length}`);
      });
    });
    setStatus(`Checked the trend for ${plural(done, "topic")}.`, "ok");
  } catch (err) {
    setFailure(err);
  }
  if (done) saveRows();
}
