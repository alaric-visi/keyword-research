// The questions people type into Google about a topic, from autocomplete.

import { isCancelled, messageOf } from "../../core/http";
import { mapLimit } from "../../core/map-limit";
import { groupQuestions, type QuestionGroup } from "../../core/question-groups";
import { expandQueries, getSuggestions } from "../../sources/suggest";

const PARALLEL = 4;

export interface SearchedQuestions {
  groups: QuestionGroup[];
  /** Why the list may be short, or "". */
  problem: string;
}

/** Throws if nothing could be asked, or on Cancel. */
export async function searchedQuestions(topic: string, country: string, signal: AbortSignal): Promise<SearchedQuestions> {
  const found: string[] = [];
  let failure: unknown = null;
  let answered = 0;
  await mapLimit(expandQueries(topic, "questions"), PARALLEL, async (query) => {
    if (failure) return;
    try {
      found.push(...(await getSuggestions("google", query, country, signal)));
      answered++;
    } catch (err) {
      failure = err;
    }
  });
  if (failure && (!answered || isCancelled(failure))) throw failure;
  return { groups: groupQuestions(found), problem: failure ? `Some searched questions are missing. ${messageOf(failure)}` : "" };
}
