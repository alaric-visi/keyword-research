// Gathers keyword ideas from autocomplete, synonym swaps and Bing into one list.

import { isCancelled, messageOf } from "../../core/http";
import { normalise } from "../../core/keywords";
import { mapLimit } from "../../core/map-limit";
import { explainBingError, getRelatedKeywords } from "../../sources/bing";
import { synonymVariants } from "../../sources/datamuse";
import { ENGINE_LABEL, expandQueries, getSuggestions, SuggestError, type Engine, type Expansion } from "../../sources/suggest";

export type SourceId = Engine | "datamuse" | "bing";

export const SOURCE_LABEL: Record<SourceId, string> = { ...ENGINE_LABEL, datamuse: "Synonyms", bing: "Bing" };

const ENGINES: Engine[] = ["google", "youtube", "duckduckgo"];
const PARALLEL = 4;
const SYNONYMS_PER_WORD = 8;

export interface Idea {
  keyword: string;
  sources: Set<SourceId>;
  /** Bing impressions, or null when Bing didn't suggest it. */
  bing: number | null;
  note?: string;
}

export interface IdeaRequest {
  seeds: string[];
  country: string;
  sources: Set<SourceId>;
  expansion: Expansion;
  bingKey: string | null;
  signal: AbortSignal;
  onProgress: (done: number, total: number) => void;
}

/** Notes why a source failed, unless the visitor cancelled. */
type Report = (err: unknown, message: string) => void;

function add(ideas: Map<string, Idea>, text: string, source: SourceId, extra: { bing?: number; note?: string } = {}): void {
  const keyword = normalise(text);
  if (!keyword) return;
  const id = keyword.toLowerCase();
  const idea = ideas.get(id) ?? { keyword, sources: new Set<SourceId>(), bing: null };
  idea.sources.add(source);
  if (extra.bing !== undefined) idea.bing = Math.max(idea.bing ?? 0, extra.bing);
  idea.note ||= extra.note;
  ideas.set(id, idea);
}

async function fromAutocomplete(ideas: Map<string, Idea>, request: IdeaRequest, report: Report): Promise<void> {
  const { seeds, country, sources, expansion, signal, onProgress } = request;
  const jobs = ENGINES.filter((engine) => sources.has(engine)).flatMap((engine) =>
    seeds.flatMap((seed) => expandQueries(seed, expansion).map((query) => ({ engine, query }))),
  );
  const failed = new Set<Engine>();
  let done = 0;
  await mapLimit(jobs, PARALLEL, async ({ engine, query }) => {
    if (failed.has(engine)) return;
    try {
      for (const suggestion of await getSuggestions(engine, query, country, signal)) add(ideas, suggestion, engine);
    } catch (err) {
      if (failed.has(engine)) return;
      failed.add(engine);
      const limited = err instanceof SuggestError && err.status === 429;
      report(
        err,
        limited
          ? `${ENGINE_LABEL[engine]} stopped early because of too many requests; wait a minute or use fewer seeds`
          : `${ENGINE_LABEL[engine]}: ${messageOf(err)}`,
      );
    } finally {
      onProgress(++done, jobs.length);
    }
  });
}

/**
 * Datamuse swaps words without context ("headless" -> "decapitated"), so each
 * swap is only kept if Google autocomplete shows people actually search it.
 */
async function fromSynonyms(ideas: Map<string, Idea>, request: IdeaRequest, report: Report): Promise<void> {
  const { seeds, country, signal } = request;
  const variants = (await Promise.all(seeds.map((seed) => synonymVariants(seed, SYNONYMS_PER_WORD, signal)))).flat();
  let unchecked = 0;
  let lastError: unknown;
  await mapLimit(variants, PARALLEL, async ({ keyword, note }) => {
    try {
      const suggestions = await getSuggestions("google", keyword, country, signal);
      const phrase = keyword.toLowerCase();
      if (suggestions.some((s) => `${s.toLowerCase()} `.startsWith(`${phrase} `))) add(ideas, keyword, "datamuse", { note });
    } catch (err) {
      unchecked++;
      lastError = err;
    }
  });
  if (variants.length && unchecked === variants.length) report(lastError, "Synonym swaps skipped (couldn't check them against autocomplete)");
}

async function fromBing(ideas: Map<string, Idea>, { seeds, country, signal }: IdeaRequest, key: string): Promise<void> {
  const lists = await Promise.all(seeds.map((seed) => getRelatedKeywords(seed, country, key, signal)));
  for (const { keyword, impressions } of lists.flat()) add(ideas, keyword, "bing", { bing: impressions });
}

/** Fills `ideas` as results arrive. Returns a note for each source that failed or was skipped. */
export async function collectIdeas(ideas: Map<string, Idea>, request: IdeaRequest): Promise<string[]> {
  const problems: string[] = [];
  const report: Report = (err, message) => void (isCancelled(err) || problems.push(message));
  const tasks = [fromAutocomplete(ideas, request, report)];
  if (request.sources.has("datamuse")) {
    tasks.push(fromSynonyms(ideas, request, report).catch((err) => report(err, `Datamuse: ${messageOf(err)}`)));
  }
  if (request.sources.has("bing")) {
    if (request.bingKey) tasks.push(fromBing(ideas, request, request.bingKey).catch((err) => report(err, `Bing: ${explainBingError(err)}`)));
    else problems.push("Bing related keywords skipped (no Bing key saved)");
  }
  await Promise.all(tasks);

  // The seeds themselves aren't ideas.
  for (const seed of request.seeds) ideas.delete(seed.toLowerCase());
  return problems;
}
