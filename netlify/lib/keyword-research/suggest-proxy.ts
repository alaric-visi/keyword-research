// Pass-through proxy for search-engine autocomplete suggestions.
//
// These endpoints are unofficial and send no CORS headers, so the browser
// can't call them directly. Only fixed engines and parameters are allowed,
// so this can't be used as an open proxy. Responses are normalised to
// { engine, query, suggestions: string[] } so the client doesn't need to know
// each engine's format.

import { corsHeaders, json } from "./bing-proxy";

interface Engine {
  url: (q: string, hl: string, gl: string) => string;
  parse: (body: unknown) => string[];
}

/** Google-style responses: ["query", ["suggestion", ...], ...] */
const openSearch = (body: unknown): string[] =>
  Array.isArray(body) && Array.isArray(body[1]) ? body[1].filter((s): s is string => typeof s === "string") : [];

const ENGINES: Record<string, Engine> = {
  google: {
    url: (q, hl, gl) =>
      `https://suggestqueries.google.com/complete/search?client=firefox&hl=${hl}&gl=${gl}&q=${encodeURIComponent(q)}`,
    parse: openSearch,
  },
  youtube: {
    url: (q, hl, gl) =>
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=${hl}&gl=${gl}&q=${encodeURIComponent(q)}`,
    parse: openSearch,
  },
  duckduckgo: {
    url: (q, hl, gl) => `https://duckduckgo.com/ac/?type=list&kl=${gl}-${hl}&q=${encodeURIComponent(q)}`,
    parse: openSearch,
  },
};

export async function handleSuggestRequest(req: Request, prefix: string, allowedOrigins?: string[]): Promise<Response> {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, allowedOrigins);
  if (origin && !cors["Access-Control-Allow-Origin"]) return json(403, { error: "Origin not allowed" }, cors);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET") return json(405, { error: "Method not allowed" }, cors);

  const url = new URL(req.url);
  const name = url.pathname.slice(prefix.length).replace(/^\/+/, "");
  const engine = ENGINES[name];
  if (!engine) return json(404, { error: "Unknown engine" }, cors);

  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (!q) return json(400, { error: "Missing q" }, cors);
  const hl = /^[a-z]{2}$/.test(url.searchParams.get("hl") ?? "") ? url.searchParams.get("hl")! : "en";
  const gl = /^[a-z]{2}$/.test(url.searchParams.get("gl") ?? "") ? url.searchParams.get("gl")! : "us";

  let res: Response;
  try {
    res = await fetch(engine.url(q, hl, gl), { headers: { "User-Agent": "Mozilla/5.0 (compatible; KeywordExplorer)" } });
  } catch {
    return json(502, { error: `Couldn't reach ${name}` }, cors);
  }
  if (!res.ok) return json(res.status === 429 ? 429 : 502, { error: `${name} returned HTTP ${res.status}` }, cors);

  let suggestions: string[] = [];
  try {
    // Google sometimes answers in Latin-1 for non-English markets; decode as UTF-8 either way.
    suggestions = engine.parse(JSON.parse(new TextDecoder("utf-8").decode(await res.arrayBuffer())));
  } catch {
    return json(502, { error: `${name} returned an unexpected response` }, cors);
  }

  return new Response(JSON.stringify({ engine: name, query: q, suggestions }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      // Suggestions change slowly; let browsers and CDNs reuse them for an hour.
      "Cache-Control": "public, max-age=3600",
      ...cors,
    },
  });
}
