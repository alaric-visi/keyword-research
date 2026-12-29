// Thin client for https://api.seodata.dev. All calls go straight from the
// visitor's browser to seodata.dev (the API sends open CORS headers), so each
// visitor's lookups count against their own key or IP, never the site owner's.

import { isDate, isNumber, isRecord, isText, records } from "../core/guards";
import { messageOf, request, type HttpOptions } from "../core/http";

const BASE = "https://api.seodata.dev";

export interface SimilarKeyword {
  keyword: string;
  volume: number;
  cpc: number | null;
  overlap: number | null;
}

export interface KeywordResult {
  keyword: string;
  volume: number;
  cpc: number | null;
  competition: number | null;
  /** When the figures were collected (ISO date). */
  cachedAt: string;
  similar: SimilarKeyword[];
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

/** Never retried: a repeat could spend a second lookup or send a second email. */
async function call(path: string, opts: Omit<HttpOptions, "service" | "retries"> = {}): Promise<Record<string, unknown>> {
  const res = await request(BASE + path, { ...opts, service: "seodata.dev" });
  const body = isRecord(res.json) ? res.json : {};
  if (res.status === 404 && typeof body.keyword === "string") {
    // seodata.dev answers 404 with a zeroed result when it has no data for a keyword.
    throw new ApiError("No data for this keyword", 404, "no_data");
  }
  if (!res.ok) {
    const [message, error, code] = [body.message, body.error, body.code].map((v) => (isText(v) ? v : undefined));
    throw new ApiError(message ?? error ?? `seodata.dev couldn't answer (HTTP ${res.status}).`, res.status, code ?? error);
  }
  return body;
}

const auth = (apiKey: string | null): Record<string, string> => (apiKey ? { Authorization: `Bearer ${apiKey}` } : {});

export async function lookupKeyword(keyword: string, country: string, apiKey: string | null, signal?: AbortSignal): Promise<KeywordResult> {
  const body = await call(`/v1/keyword?${new URLSearchParams({ q: keyword, country })}`, { headers: auth(apiKey), signal });
  if (!isText(body.keyword) || !isNumber(body.volume)) throw new ApiError("seodata.dev sent a reply this app doesn't understand.", 200);
  return {
    keyword: body.keyword,
    volume: body.volume,
    cpc: isNumber(body.cpc) ? body.cpc : null,
    competition: isNumber(body.competition) ? body.competition : null,
    cachedAt: isDate(body.cached_at) ? body.cached_at : new Date().toISOString(),
    similar: records(body.similar).flatMap((s) =>
      isText(s.keyword) && isNumber(s.volume)
        ? [{ keyword: s.keyword, volume: s.volume, cpc: isNumber(s.cpc) ? s.cpc : null, overlap: isNumber(s.overlap) ? s.overlap : null }]
        : [],
    ),
  };
}

/** What's left on a key. Doesn't use a lookup; throws ApiError 401 if the key isn't valid. */
export async function fetchAccount(apiKey: string, signal?: AbortSignal): Promise<{ remaining: number | null }> {
  const body = await call("/v1/account", { headers: auth(apiKey), signal, timeoutMs: 5000 });
  if (body.plan === "unlimited") return { remaining: null };
  const usage = isRecord(body.usage) ? body.usage : {};
  if (!isNumber(usage.remaining)) throw new ApiError("seodata.dev didn't say how many lookups are left.", 200);
  return { remaining: usage.remaining };
}

const post = (path: string, body: unknown) =>
  call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const requestCode = (email: string) => post("/v1/register", { email });

/** Exchanges the emailed 6-digit code for an API key. */
export async function verifyCode(email: string, code: string): Promise<string> {
  const body = await post("/v1/verify", { email, code });
  // The docs don't pin the field name, so look for anything that looks like a key.
  const key = [body.key, body.api_key, body.apiKey].find(isText) ?? Object.values(body).find((v) => isText(v) && v.startsWith("sd_"));
  if (isText(key)) return key;
  throw new ApiError("Verified, but the response didn't include a key.", 200);
}

/** Turns an API error into a sentence a visitor can act on. */
export function explainError(err: unknown, hasKey: boolean): string {
  if (!(err instanceof ApiError)) return messageOf(err);
  if (err.status === 429) {
    if (err.code === "daily_new_keyword_limit") {
      return "You've hit the daily fair-use limit for brand-new keywords. Keywords already in the database still work; new ones reset at 00:00 UTC.";
    }
    return hasKey
      ? "Your key has used up its lookups for now. The free plan allows 50 a day and 500 a month; seodata.dev/pricing has an unlimited plan."
      : "You've used today's 20 anonymous lookups. Add a free API key to get 50 a day.";
  }
  if (err.status === 401 || err.status === 403) return "seodata.dev rejected that API key. Check it in the key panel.";
  return err.message;
}
