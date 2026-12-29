// Client for the Bing Webmaster Tools API, called through our pass-through
// proxy (Bing's API has no CORS headers). The visitor's own Bing API key goes
// in a header; the proxy adds it to the Bing request.

import { isRecord, records } from "../core/guards";
import { messageOf, request } from "../core/http";
import { PROXY_BASE } from "./proxy-url";

export interface BingWeek {
  /** ISO date (yyyy-mm-dd) for the start of the week. */
  date: string;
  impressions: number;
  broadImpressions: number;
}

export interface BingRelated {
  keyword: string;
  impressions: number;
  broadImpressions: number;
}

export interface BingSite {
  url: string;
  verified: boolean;
}

export interface BingQueryRow {
  query: string;
  date: string;
  impressions: number;
  clicks: number;
  avgImpressionPosition: number;
  avgClickPosition: number;
}

class BingError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
  ) {
    super(message);
    this.name = "BingError";
  }
}

/** Bing's JSON dates look like "/Date(1316645995221-0700)/"; ISO strings are handled too. */
export function parseBingDate(raw: unknown): string {
  if (typeof raw !== "string" || !raw) return "";
  const m = /\/Date\((-?\d+)/.exec(raw);
  const d = m ? new Date(Number(m[1])) : new Date(raw);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Bing's market language for a country. Bing expects a country code plus a
 * language tag such as "en-US"; this picks the main language for each market.
 */
const LANGUAGE: Record<string, string> = {
  us: "en-US", gb: "en-GB", au: "en-AU", ca: "en-CA", in: "en-IN", ie: "en-IE", nz: "en-NZ",
  za: "en-ZA", sg: "en-SG", ph: "en-PH", my: "en-MY", ng: "en-NG", ke: "en-KE",
  de: "de-DE", at: "de-AT", ch: "de-CH", fr: "fr-FR", be: "nl-BE", nl: "nl-NL",
  es: "es-ES", mx: "es-MX", ar: "es-AR", co: "es-CO", cl: "es-CL", pe: "es-PE", bo: "es-BO",
  it: "it-IT", br: "pt-BR", pt: "pt-PT", se: "sv-SE", no: "nb-NO", dk: "da-DK", fi: "fi-FI",
  pl: "pl-PL", cz: "cs-CZ", jp: "ja-JP", kr: "ko-KR", tr: "tr-TR", eg: "ar-EG", sa: "ar-SA",
  ae: "ar-AE", th: "th-TH", vn: "vi-VN", id: "id-ID", hk: "zh-HK", tw: "zh-TW", il: "he-IL",
  ua: "uk-UA", hr: "hr-HR", gr: "el-GR", hu: "hu-HU", lt: "lt-LT", lv: "lv-LV",
};

export const bingLanguage = (country: string) => LANGUAGE[country] ?? "en-US";

/** Calls one Bing method through the proxy and returns the rows of its "d" payload. */
async function bingCall(method: string, params: Record<string, string>, apiKey: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const res = await request(`${PROXY_BASE}/bing/${method}?${new URLSearchParams(params)}`, {
    service: "Bing",
    headers: { "X-Bing-Api-Key": apiKey },
    retries: 1,
    signal,
  });
  if (res.json === undefined) {
    // A static host with no proxy usually answers with an HTML page.
    throw new BingError(
      res.status === 404 || res.text.trimStart().startsWith("<")
        ? "Bing lookups need the API proxy, and this site doesn't have one set up yet."
        : `Bing returned an unexpected response (HTTP ${res.status}).`,
      res.status,
    );
  }

  const body = isRecord(res.json) ? res.json : {};
  if (!res.ok || typeof body.ErrorCode === "number") {
    const msg = String(body.Message ?? "").replace(/^ERROR!+\s*/i, "");
    throw new BingError(msg || `Bing request failed (HTTP ${res.status})`, res.status, typeof body.ErrorCode === "number" ? body.ErrorCode : undefined);
  }
  return records("d" in body ? body.d : res.json);
}

/** GetKeywordStats: weekly impressions for one keyword. */
export async function getKeywordStats(
  keyword: string,
  country: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<{ weeks: BingWeek[]; language: string }> {
  const language = bingLanguage(country);
  const raw = await bingCall("GetKeywordStats", { q: keyword, country, language }, apiKey, signal);
  // If Bing returns rows for more than one query, keep the ones for this keyword.
  const exact = raw.filter((r) => String(r.Query ?? "").toLowerCase() === keyword.toLowerCase());
  const weeks = (exact.length ? exact : raw)
    .map((r) => ({ date: parseBingDate(r.Date), impressions: num(r.Impressions), broadImpressions: num(r.BroadImpressions) }))
    .filter((w) => w.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  return { weeks, language };
}

/** GetRelatedKeywords: related searches with their impressions over the last ~6 months. */
export async function getRelatedKeywords(keyword: string, country: string, apiKey: string, signal?: AbortSignal): Promise<BingRelated[]> {
  const end = new Date();
  const start = new Date(end.getTime() - 182 * 864e5);
  const raw = await bingCall(
    "GetRelatedKeywords",
    { q: keyword, country, language: bingLanguage(country), startDate: isoDay(start), endDate: isoDay(end) },
    apiKey,
    signal,
  );
  return raw
    .map((r) => ({ keyword: String(r.Query ?? ""), impressions: num(r.Impressions), broadImpressions: num(r.BroadImpressions) }))
    .filter((r) => r.keyword);
}

/** GetUserSites: the sites in the visitor's Bing Webmaster Tools account. */
export async function getUserSites(apiKey: string, signal?: AbortSignal): Promise<BingSite[]> {
  const raw = await bingCall("GetUserSites", {}, apiKey, signal);
  return raw.map((r) => ({ url: String(r.Url ?? ""), verified: r.IsVerified !== false })).filter((s) => s.url);
}

/** GetQueryStats / GetPageQueryStats: searches that showed the site (or one page) in Bing. */
export async function getQueryStats(siteUrl: string, apiKey: string, page?: string, signal?: AbortSignal): Promise<BingQueryRow[]> {
  const raw = page
    ? await bingCall("GetPageQueryStats", { siteUrl, page }, apiKey, signal)
    : await bingCall("GetQueryStats", { siteUrl }, apiKey, signal);
  return raw
    .map((r) => ({
      query: String(r.Query ?? ""),
      date: parseBingDate(r.Date),
      impressions: num(r.Impressions),
      clicks: num(r.Clicks),
      avgImpressionPosition: num(r.AvgImpressionPosition),
      avgClickPosition: num(r.AvgClickPosition),
    }))
    .filter((r) => r.query);
}

export function explainBingError(err: unknown): string {
  if (!(err instanceof BingError)) return messageOf(err);
  const m = err.message;
  if (/InvalidApiKey/i.test(m) || err.code === 3) {
    return "Bing rejected that API key. Check your Bing Webmaster Tools key in the key panel.";
  }
  if (/throttl/i.test(m) || err.status === 429) {
    return "Bing is limiting requests for this key right now. Wait a little and try again.";
  }
  if (/NotAuthorized|UserNotAuthorized/i.test(m)) {
    return "Bing says this key can't access that site. Check that the site is verified in your Bing Webmaster Tools account.";
  }
  if (/Origin not allowed/i.test(m)) return "This site isn't allowed to use the API proxy (check ALLOWED_ORIGINS).";
  return m;
}
