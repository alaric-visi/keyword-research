// Who may use the proxy, and how it talks to the providers behind it.

const UPSTREAM_TIMEOUT_MS = 8_000;

export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Bing-Api-Key, X-DataForSEO-Login",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin, Sec-Fetch-Site",
  };
  if (origin && allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

/** Reads the ALLOWED_ORIGINS setting: other websites allowed to call the proxy, separated by commas. */
export function originsFromEnv(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
}

export interface Access {
  cors: Record<string, string>;
  refusal: { status: number; message: string } | null;
}

/**
 * Lets this site's own pages in, plus any origin on the allowed list.
 * Browsers leave Origin out of same-site reads, but also out of "no-cors"
 * requests from other websites, so Sec-Fetch-Site is checked as well. It is
 * all that marks this site's own POST requests, and pages can't set it themselves.
 */
export function checkAccess(req: Request, allowed: string[], method = "GET"): Access {
  const origin = req.headers.get("Origin");
  const cors = corsHeaders(origin, allowed);
  const from = req.headers.get("Sec-Fetch-Site");
  const crossSite = from !== "same-origin" && (origin !== null || from === "cross-site");
  if (crossSite && !cors["Access-Control-Allow-Origin"]) return { cors, refusal: { status: 403, message: "Origin not allowed" } };
  if (req.method !== method && req.method !== "OPTIONS") return { cors, refusal: { status: 405, message: "Method not allowed" } };
  return { cors, refusal: null };
}

export const REPLY_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...REPLY_HEADERS, ...extra } });
}

/** Null when the provider can't be reached or takes too long. */
export function fetchUpstream(url: string | URL, init: RequestInit, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<Response | null> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
}

/** Passes on a provider's own "try again later". */
export function retryAfter(res: Response): Record<string, string> {
  const value = res.headers.get("Retry-After");
  return value ? { "Retry-After": value } : {};
}
