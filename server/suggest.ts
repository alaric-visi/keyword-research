// Pass-through proxy for search-engine autocomplete suggestions.
//
// These endpoints are unofficial and send no CORS headers, so the browser
// can't call them directly. Only fixed engines and parameters are allowed,
// so this can't be used as an open proxy. Responses are normalised to
// { engine, query, suggestions: string[] } so the client doesn't need to know
// each engine's format.

import { fetchUpstream, json, retryAfter } from "./access.ts";
import type { Service } from "./proxy.ts";

interface Engine {
  url: (q: string, hl: string, gl: string) => string;
  parse: (body: unknown) => string[];
}

/** Google-style responses: ["query", ["suggestion", ...], ...] */
const openSearch = (body: unknown): string[] =>
  Array.isArray(body) && Array.isArray(body[1]) ? body[1].filter((s): s is string => typeof s === "string") : [];

/**
 * DuckDuckGo regions that aren't simply "country-language", from
 * https://duckduckgo.com/duckduckgo-help-pages/settings/params/
 * Countries it has no region for use the nearest wider one.
 */
const DDG_REGION: Record<string, string> = {
  gb: "uk-en", jp: "jp-jp", kr: "kr-kr", hk: "hk-tzh", tw: "tw-tzh", no: "no-no",
  eg: "xa-ar", sa: "xa-ar", ae: "xa-ar", bo: "xl-es", ng: "wt-wt", ke: "wt-wt",
};

const GOOGLE = "https://suggestqueries.google.com/complete/search?client=firefox";

const ENGINES: Record<string, Engine> = {
  google: { url: (q, hl, gl) => `${GOOGLE}&hl=${hl}&gl=${gl}&q=${encodeURIComponent(q)}`, parse: openSearch },
  youtube: { url: (q, hl, gl) => `${GOOGLE}&ds=yt&hl=${hl}&gl=${gl}&q=${encodeURIComponent(q)}`, parse: openSearch },
  duckduckgo: {
    url: (q, hl, gl) => `https://duckduckgo.com/ac/?type=list&kl=${DDG_REGION[gl] ?? `${gl}-${hl}`}&q=${encodeURIComponent(q)}`,
    parse: openSearch,
  },
};

const error = (message: string) => ({ error: message });
const twoLetters = (value: string | null, fallback: string) => (/^[a-z]{2}$/.test(value ?? "") ? value! : fallback);

async function handle(name: string, params: URLSearchParams): Promise<Response> {
  const engine = Object.hasOwn(ENGINES, name) ? ENGINES[name] : null;
  if (!engine) return json(404, error("Unknown engine"));

  const q = (params.get("q") ?? "").trim().slice(0, 120);
  if (!q) return json(400, error("Missing q"));
  const hl = twoLetters(params.get("hl"), "en");
  const gl = twoLetters(params.get("gl"), "us");

  const res = await fetchUpstream(engine.url(q, hl, gl), { headers: { "User-Agent": "Mozilla/5.0 (compatible; KeywordExplorer)" } });
  if (!res) return json(502, error(`Couldn't reach ${name}`));
  if (!res.ok) return json(res.status === 429 ? 429 : 502, error(`${name} returned HTTP ${res.status}`), retryAfter(res));

  let suggestions: string[];
  try {
    // Google sometimes answers in Latin-1 for non-English markets; decode as UTF-8 either way.
    suggestions = engine.parse(JSON.parse(new TextDecoder("utf-8").decode(await res.arrayBuffer())));
  } catch {
    return json(502, error(`${name} returned an unexpected response`));
  }

  // Suggestions change slowly; let browsers and CDNs reuse them for an hour.
  return json(200, { engine: name, query: q, suggestions }, { "Cache-Control": "public, max-age=3600" });
}

export const suggest: Service = { handle, error };
