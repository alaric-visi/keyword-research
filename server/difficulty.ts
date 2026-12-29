// Ranking difficulty from DataForSEO: /api/keyword-research/difficulty/check.
//
// Uses the visitor's own DataForSEO login (from the X-DataForSEO-Login header) and stores and
// logs nothing. DataForSEO charges for each request, so nothing here ever repeats one.
// https://docs.dataforseo.com/v3/dataforseo_labs/google/bulk_keyword_difficulty/live/

import { fetchUpstream, json } from "./access.ts";
import type { Service } from "./proxy.ts";

const ADDRESS = "https://api.dataforseo.com/v3/dataforseo_labs/google/bulk_keyword_difficulty/live";
/** Long, because giving up on a request doesn't stop it being charged. Netlify stops functions after 60 seconds. */
const TIMEOUT_MS = 45_000;

/** DataForSEO's limit for one request. Keep both in step with src/sources/dataforseo.ts. */
const MAX_KEYWORDS = 1000;
const MAX_LENGTH = 100;

/**
 * DataForSEO's number and main language for each country in src/core/countries.ts, from its list of 2 November 2026:
 * https://cdn.dataforseo.com/v3/locations/locations_and_languages_dataforseo_labs_2026_11_02.csv
 */
const PLACES: Record<string, [location: number, language: string]> = {
  us: [2840, "en"], gb: [2826, "en"], de: [2276, "de"], fr: [2250, "fr"], es: [2724, "es"], it: [2380, "it"], br: [2076, "pt"], in: [2356, "en"], jp: [2392, "ja"],
  au: [2036, "en"], ca: [2124, "en"], nl: [2528, "nl"], se: [2752, "sv"], no: [2578, "nb"], dk: [2208, "da"], fi: [2246, "fi"], pl: [2616, "pl"], cz: [2203, "cs"],
  kr: [2410, "ko"], mx: [2484, "es"], ar: [2032, "es"], co: [2170, "es"], za: [2710, "en"], tr: [2792, "tr"], eg: [2818, "ar"], ng: [2566, "en"], ke: [2404, "en"],
  th: [2764, "th"], vn: [2704, "vi"], id: [2360, "id"], ph: [2608, "en"], my: [2458, "en"], sg: [2702, "en"], hk: [2344, "zh-TW"], tw: [2158, "zh-TW"], at: [2040, "de"],
  ch: [2756, "de"], be: [2056, "nl"], pt: [2620, "pt"], ie: [2372, "en"], nz: [2554, "en"], il: [2376, "he"], sa: [2682, "ar"], ae: [2784, "ar"], ua: [2804, "uk"],
  hr: [2191, "hr"], gr: [2300, "el"], hu: [2348, "hu"], lt: [2440, "lt"], lv: [2428, "lv"], cl: [2152, "es"], pe: [2604, "es"], bo: [2068, "es"],
};

type Problem = "login" | "funds" | "daily-limit" | "address" | "limit" | "bad-request" | "unreachable";
const STATUS: Record<Problem, number> = { login: 401, funds: 402, "daily-limit": 402, address: 403, limit: 429, "bad-request": 400, unreachable: 502 };
const error = (code: string) => ({ error: code });
const fail = (problem: Problem) => json(STATUS[problem], error(problem));

const OK = 20000;
/** DataForSEO's own codes, which it usually sends with a 200, and the HTTP statuses it uses instead: https://docs.dataforseo.com/v3/appendix/errors/ */
const PROBLEMS: Record<number, Problem> = {
  401: "login", 40100: "login", 402: "funds", 40200: "funds", 40210: "funds", 40203: "daily-limit", 40207: "address",
  429: "limit", 40202: "limit", 40209: "limit", 40501: "bad-request", 40503: "bad-request", 40506: "bad-request",
};

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const first = (v: unknown): Json => (Array.isArray(v) && isRecord(v[0]) ? v[0] : {});

const isKeyword = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_LENGTH;

async function handle(name: string, _params: URLSearchParams, req: Request): Promise<Response> {
  if (name !== "check") return json(404, error("not-found"));
  const login = req.headers.get("X-DataForSEO-Login") ?? "";
  if (!/^[A-Za-z0-9+/]+=*$/.test(login)) return fail("login");

  const asked: unknown = await req.json().catch(() => null);
  if (!isRecord(asked)) return fail("bad-request");
  const { country, keywords } = asked;
  const place = typeof country === "string" && Object.hasOwn(PLACES, country) ? PLACES[country] : null;
  if (!place || !Array.isArray(keywords) || !keywords.length || keywords.length > MAX_KEYWORDS || !keywords.every(isKeyword)) return fail("bad-request");

  const res = await fetchUpstream(
    ADDRESS,
    { method: "POST", headers: { Authorization: `Basic ${login}`, "Content-Type": "application/json" }, body: JSON.stringify([{ keywords, location_code: place[0], language_code: place[1] }]) },
    TIMEOUT_MS,
  );
  const reply: unknown = await res?.json().catch(() => null);
  if (!res) return fail("unreachable");
  if (!isRecord(reply)) return fail(PROBLEMS[res.status] ?? "unreachable");
  const task = first(reply.tasks);
  const code = [reply.status_code, task.status_code].find((c) => c !== OK);
  if (!res.ok || code !== undefined) return fail(PROBLEMS[Number(code)] ?? PROBLEMS[res.status] ?? "unreachable");

  const { items } = first(task.result);
  const found = (Array.isArray(items) ? items : []).filter(isRecord).map((i) => [i.keyword, i.keyword_difficulty]);
  return json(200, { found, cost: reply.cost });
}

export const difficulty: Service = { method: "POST", handle, error: () => error("not-allowed") };
