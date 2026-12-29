// Looking keywords up on seodata.dev, within the visitor's allowance.

import { plural, quoteList, rowId } from "../../core/keywords";
import { isCancelled } from "../../core/http";
import { isWaiting, type Row } from "../../core/research-list";
import { ApiError, explainError, lookupKeyword } from "../../sources/seodata";
import { countAnonymousLookup, currentAllowance, describeAllowance, markAnonymousUsedUp, refreshAllowance } from "../../store/allowance";
import { seodataKey } from "../../store/keys";
import { isBusy, setStatus, whileBusy } from "../../ui/status";
import { rows } from "../projects/lists";
import { notLookedUp, runBatch } from "./batch";
import { addResult, markNoData, setSearched } from "./seodata-list";

/**
 * Checks a batch against the lookups left. Returns how many to run: all of
 * them, as many as fit, or none if the visitor would rather not start.
 */
function planBatch(wanted: number): number {
  const allowance = currentAllowance();
  const left = allowance?.remaining ?? null;
  if (!allowance || left === null || wanted <= left) return wanted;
  if (left === 0) {
    return confirm(`${describeAllowance(allowance)} Keywords seodata.dev can't look up will be reported as errors. Try anyway?`) ? wanted : 0;
  }
  return confirm(`This needs ${wanted} lookups. ${describeAllowance(allowance)} Look up the first ${left} only?`) ? left : 0;
}

/** Null when seodata.dev has nothing for the keyword, which still uses a lookup. */
async function lookUpOne(keyword: string, country: string, signal: AbortSignal) {
  const result = await lookupKeyword(keyword, country, seodataKey.value, signal).catch((err: unknown) => {
    if (err instanceof ApiError && err.code === "no_data") return null;
    if (!seodataKey.value && err instanceof ApiError && err.status === 429 && err.code !== "daily_new_keyword_limit") markAnonymousUsedUp();
    throw err;
  });
  if (!seodataKey.value) countAnonymousLookup();
  return result;
}

interface Wanted {
  keyword: string;
  country: string;
}

/**
 * Looks up as many as the allowance covers. `stillWanted` is asked before each one, and
 * a keyword it turns down costs nothing.
 */
async function run(wanted: Wanted[], asSeed: boolean, stillWanted: (w: Wanted) => boolean = () => true): Promise<string[]> {
  const cancelled = await whileBusy(async (signal) => {
    setStatus("Checking how many lookups are left…");
    await refreshAllowance(signal);
    return signal.aborted;
  });
  const batch = cancelled ? [] : wanted.slice(0, planBatch(wanted.length));
  if (!batch.length) {
    setStatus("Nothing was looked up.");
    return [];
  }

  const found: string[] = [];
  const noData: string[] = [];
  let spared = 0;
  const { failure } = await runBatch("Looking up", batch, async (item, signal) => {
    if (!stillWanted(item)) return void spared++;
    const { keyword, country } = item;
    const result = await lookUpOne(keyword, country, signal);
    if (!result) {
      markNoData(keyword, country);
      return void noData.push(keyword);
    }
    addResult(result, keyword, country, asSeed);
    found.push(result.keyword);
  });

  const missing = noData.length
    ? ` seodata.dev has no data for ${quoteList(noData)} yet (brand-new keywords can take a moment; try again shortly).`
    : "";
  const skipped = wanted.length - found.length - noData.length - spared;
  const notRun = skipped > 0 && wanted.length > 1 ? notLookedUp(skipped) : "";
  const free = spared ? ` ${plural(spared, "more was", "more were")} filled in from related keywords, without using a lookup.` : "";
  if (failure) setStatus(`${explainError(failure, !!seodataKey.value)}${notRun}${free}${missing}`, isCancelled(failure) ? "info" : "error");
  else setStatus(`Looked up ${plural(found.length, "keyword")}.${notRun}${free}${missing}`, found.length ? "ok" : "error");
  void refreshAllowance(); // Not awaited: the visitor may already be searching again.
  return found;
}

/** `asSeed` marks the keywords as the visitor's own searches rather than related ones. */
export async function runLookups(requested: string[], country: string, asSeed: boolean): Promise<void> {
  if (isBusy()) return;
  const found = await run(requested.map((keyword) => ({ keyword, country })), asSeed);
  if (asSeed && found.length) setSearched(found, country);
}

const MAX_WAITING = 50;

/** Keywords on the list with no figures yet, and how many of them one press will look up. */
export function waitingKeywords(): { waiting: Row[]; next: number } {
  const waiting = [...rows.values()].filter(isWaiting);
  return { waiting, next: Math.min(waiting.length, currentAllowance()?.remaining ?? MAX_WAITING, MAX_WAITING) };
}

export async function lookUpWaiting(): Promise<void> {
  const { waiting, next } = waitingKeywords();
  if (isBusy() || !next) return;
  // A related keyword's volume may arrive with an earlier answer.
  await run(waiting.slice(0, next), true, ({ keyword, country }) => rows.get(rowId(keyword, country))?.volume === null);
}
