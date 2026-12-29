import { plural } from "../../core/keywords";
import { setStatus, whileBusy } from "../../ui/status";

export const MAX_BATCH = 10;

export interface BatchResult {
  done: number;
  /** What stopped the batch early, or null if every keyword was tried. */
  failure: unknown;
}

/** Looks keywords up one at a time. Stops at the first failure, because limits apply to the rest too. */
export async function runBatch<T extends { keyword: string }>(doing: string, items: T[], lookUp: (item: T, signal: AbortSignal) => Promise<void>): Promise<BatchResult> {
  let done = 0;
  try {
    await whileBusy(async (signal) => {
      for (const item of items) {
        const progress = items.length > 1 ? ` (${done + 1} of ${items.length})` : "";
        setStatus(`${doing} “${item.keyword}”${progress}…`);
        await lookUp(item, signal);
        done++;
      }
    });
  } catch (failure) {
    return { done, failure };
  }
  return { done, failure: null };
}

/** " 2 keywords weren't looked up." */
export const notLookedUp = (count: number) => ` ${plural(count, "keyword wasn't", "keywords weren't")} looked up.`;
