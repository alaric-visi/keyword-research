// Pass-through proxy for the Bing Webmaster Tools keyword API.
//
// Bing's API sends no CORS headers, so browsers can't read its responses.
// This forwards a request to Bing and sends the reply back with CORS headers.
// It uses the visitor's own Bing API key (from the X-Bing-Api-Key header) and
// stores and logs nothing. Only whitelisted methods and parameters get through,
// so it can't be used as an open proxy.
//
// It uses only the standard Fetch API, so the same code runs in the Vite dev
// server (see vite.config.ts) and in a Cloudflare Worker (see worker/index.ts).

const BING_BASE = "https://ssl.bing.com/webmaster/api.svc/json/";

/** Bing methods the proxy forwards, and the only query parameters each may carry. */
const ALLOWED: Record<string, string[]> = {
  GetKeywordStats: ["q", "country", "language"],
  GetRelatedKeywords: ["q", "country", "language", "startDate", "endDate"],
  GetUserSites: [],
  GetQueryStats: ["siteUrl"],
  GetPageQueryStats: ["siteUrl", "page"],
};

export interface ProxyOptions {
  /** Path prefix the proxy is mounted at, e.g. "/api/bing". */
  prefix: string;
  /** Origins allowed to call the proxy. Empty or ["*"] allows any. */
  allowedOrigins?: string[];
}

export function corsHeaders(origin: string | null, allowed: string[] | undefined): Record<string, string> {
  const any = !allowed?.length || allowed.includes("*");
  const allowOrigin = any ? "*" : origin && allowed!.includes(origin) ? origin : "";
  const h: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "X-Bing-Api-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowOrigin) h["Access-Control-Allow-Origin"] = allowOrigin;
  return h;
}

export function json(status: number, body: unknown, extra: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

export async function handleBingRequest(req: Request, opts: ProxyOptions): Promise<Response> {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, opts.allowedOrigins);

  const originBlocked = origin && !cors["Access-Control-Allow-Origin"];
  if (originBlocked) return json(403, { ErrorCode: -1, Message: "Origin not allowed" }, cors);

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET") return json(405, { ErrorCode: -1, Message: "Method not allowed" }, cors);

  const url = new URL(req.url);
  const method = url.pathname.slice(opts.prefix.length).replace(/^\/+/, "");
  const params = ALLOWED[method];
  if (!params) return json(404, { ErrorCode: -1, Message: "Unknown method" }, cors);

  const apiKey = req.headers.get("X-Bing-Api-Key")?.trim();
  if (!apiKey) return json(401, { ErrorCode: 3, Message: "InvalidApiKey" }, cors);

  const upstream = new URL(BING_BASE + method);
  for (const p of params) {
    const v = url.searchParams.get(p);
    if (v !== null) upstream.searchParams.set(p, v.slice(0, 500));
  }
  upstream.searchParams.set("apikey", apiKey);

  let res: Response;
  try {
    res = await fetch(upstream, { headers: { Accept: "application/json" } });
  } catch {
    return json(502, { ErrorCode: -1, Message: "Couldn't reach Bing" }, cors);
  }

  return new Response(await res.text(), {
    status: res.status,
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-store",
      ...cors,
    },
  });
}
