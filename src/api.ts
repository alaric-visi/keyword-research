// Thin client for https://api.seodata.dev. All calls go straight from the
// visitor's browser to seodata.dev (the API sends open CORS headers), so each
// visitor's lookups count against their own key or IP, never the site owner's.

const BASE = "https://api.seodata.dev";

export interface SimilarKeyword {
  keyword: string;
  volume: number;
  cpc: number;
  overlap: number;
}

export interface KeywordResult {
  keyword: string;
  volume: number;
  cpc: number;
  competition: number;
  country: string;
  cached: boolean;
  cached_at?: string;
  similar?: SimilarKeyword[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, init);
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("Couldn't reach seodata.dev. Check your connection and try again.", 0);
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }

  if (res.status === 404 && body && typeof (body as { keyword?: unknown }).keyword === "string") {
    // seodata.dev answers 404 with a zeroed result when it has no data for a keyword.
    throw new ApiError("No data for this keyword", 404, "no_data");
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; message?: string; code?: string };
    const code = b.code ?? b.error;
    throw new ApiError(b.message ?? b.error ?? `Request failed (HTTP ${res.status})`, res.status, code);
  }
  return body as T;
}

export function lookupKeyword(
  keyword: string,
  country: string,
  apiKey: string | null,
  signal?: AbortSignal,
): Promise<KeywordResult> {
  const params = new URLSearchParams({ q: keyword, country });
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return request<KeywordResult>(`/v1/keyword?${params}`, { headers, signal });
}

export function requestCode(email: string): Promise<unknown> {
  return request("/v1/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

/** Exchanges the emailed 6-digit code for an API key. */
export async function verifyCode(email: string, code: string): Promise<string> {
  const body = await request<Record<string, unknown>>("/v1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  // The docs don't pin the field name, so look for anything that looks like a key.
  const direct = body.key ?? body.api_key ?? body.apiKey;
  if (typeof direct === "string") return direct;
  const found = Object.values(body).find((v) => typeof v === "string" && v.startsWith("sd_"));
  if (typeof found === "string") return found;
  throw new ApiError("Verified, but the response didn't include a key.", 200);
}

/** Turns an API error into a sentence a visitor can act on. */
export function explainError(err: unknown, hasKey: boolean): string {
  if (!(err instanceof ApiError)) return (err as Error)?.message ?? "Something went wrong.";
  if (err.status === 429) {
    if (err.code === "daily_new_keyword_limit") {
      return "You've hit the daily fair-use limit for brand-new keywords. Keywords already in the database still work; new ones reset at 00:00 UTC.";
    }
    return hasKey
      ? "Your key has used up its lookups for now. The free plan allows 50 a day and 500 a month; seodata.dev/pricing has an unlimited plan."
      : "You've used today's 20 anonymous lookups. Add a free API key above to get 50 a day.";
  }
  if (err.status === 401 || err.status === 403) {
    return "seodata.dev rejected that API key. Check it in the key panel.";
  }
  return err.message;
}
