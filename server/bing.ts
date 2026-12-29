// Pass-through proxy for the Bing Webmaster Tools keyword API.
//
// Bing's API sends no CORS headers, so browsers can't read its responses.
// This uses the visitor's own Bing API key (from the X-Bing-Api-Key header) and
// stores and logs nothing. Only whitelisted methods and parameters get through,
// so it can't be used as an open proxy.

import { fetchUpstream, json, REPLY_HEADERS, retryAfter } from "./access.ts";
import type { Service } from "./proxy.ts";

const BING_BASE = "https://ssl.bing.com/webmaster/api.svc/json/";

/** Bing methods the proxy forwards, and the only query parameters each may carry. */
const ALLOWED: Record<string, string[]> = {
  GetKeywordStats: ["q", "country", "language"],
  GetRelatedKeywords: ["q", "country", "language", "startDate", "endDate"],
  GetUserSites: [],
  GetQueryStats: ["siteUrl"],
  GetPageQueryStats: ["siteUrl", "page"],
};

const error = (message: string, code = -1) => ({ ErrorCode: code, Message: message });

async function handle(method: string, query: URLSearchParams, { headers }: Request): Promise<Response> {
  const params = Object.hasOwn(ALLOWED, method) ? ALLOWED[method] : null;
  if (!params) return json(404, error("Unknown method"));

  const apiKey = headers.get("X-Bing-Api-Key")?.trim();
  if (!apiKey) return json(401, error("InvalidApiKey", 3));

  const upstream = new URL(BING_BASE + method);
  for (const p of params) {
    const v = query.get(p);
    if (v !== null) upstream.searchParams.set(p, v.slice(0, 500));
  }
  upstream.searchParams.set("apikey", apiKey);

  // The key is in this address, so it must never be logged or put in an error message.
  const res = await fetchUpstream(upstream, { headers: { Accept: "application/json" } });
  const body = await res?.text().catch(() => null); // The time limit can also run out part-way through the reply.
  if (!res || typeof body !== "string") return json(502, error("Couldn't reach Bing"));

  return new Response(body, { status: res.status, headers: { ...REPLY_HEADERS, ...retryAfter(res) } });
}

export const bing: Service = { handle, error };
