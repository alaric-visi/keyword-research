// Autocomplete suggestions from Google, YouTube and DuckDuckGo, through the
// site's proxy (these endpoints are unofficial and have no CORS headers).

import { isRecord, isText, texts } from "../core/guards";
import { request } from "../core/http";
import { bingLanguage } from "./bing";
import { PROXY_BASE } from "./proxy-url";

export type Engine = "google" | "youtube" | "duckduckgo";
export type Expansion = "basic" | "questions" | "prepositions" | "alphabet";

export const ENGINE_LABEL: Record<Engine, string> = {
  google: "Google",
  youtube: "YouTube",
  duckduckgo: "DuckDuckGo",
};

const QUESTION_WORDS = ["how", "what", "why", "when", "where", "which", "who", "can", "is", "does"];
const PREPOSITIONS = ["for", "with", "without", "vs", "to", "near", "like", "or"];

/** The queries to send for one seed, given the chosen expansion. */
export function expandQueries(seed: string, mode: Expansion): string[] {
  switch (mode) {
    case "questions":
      return [seed, ...QUESTION_WORDS.map((w) => `${w} ${seed}`)];
    case "prepositions":
      return [seed, ...PREPOSITIONS.map((p) => `${seed} ${p}`)];
    case "alphabet":
      return [seed, ..."abcdefghijklmnopqrstuvwxyz".split("").map((l) => `${seed} ${l}`)];
    default:
      return [seed];
  }
}

export class SuggestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function getSuggestions(engine: Engine, q: string, country: string, signal?: AbortSignal): Promise<string[]> {
  const hl = bingLanguage(country).slice(0, 2).toLowerCase();
  const res = await request(`${PROXY_BASE}/suggest/${engine}?${new URLSearchParams({ q, hl, gl: country })}`, {
    service: ENGINE_LABEL[engine],
    retries: 2,
    signal,
  });
  if (!isRecord(res.json)) {
    throw new SuggestError(
      res.text.trimStart().startsWith("<")
        ? "Autocomplete needs the API proxy, and this site doesn't have one set up yet."
        : `Unexpected response from the proxy (HTTP ${res.status}).`,
      res.status,
    );
  }
  if (!res.ok) throw new SuggestError(isText(res.json.error) ? res.json.error : `HTTP ${res.status}`, res.status);
  return texts(res.json.suggestions);
}
