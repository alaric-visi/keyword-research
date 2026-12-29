// Client for ranking difficulty from DataForSEO, called through our own server (server/difficulty.ts),
// because the login mustn't be used straight from a browser. DataForSEO charges for each request.

import { isNumber, isRecord, isText } from "../core/guards";
import { ConnectionError, messageOf, request } from "../core/http";
import { PROXY_BASE } from "./proxy-url";

/** The most keywords in one request. Keep both in step with server/difficulty.ts. */
export const MAX_KEYWORDS = 1000;
export const MAX_LENGTH = 100;

/** DataForSEO's prices in US dollars, December 2026: https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api */
const PER_REQUEST = 0.012;
const PER_KEYWORD = 0.00012;
export const priceOf = (keywords: number, requests: number) => requests * PER_REQUEST + keywords * PER_KEYWORD;

class DataForSeoError extends Error {
  constructor(readonly code: string) {
    super("DataForSEO couldn't answer. Try again in a moment.");
    this.name = "DataForSeoError";
  }
}

/** Headers can't hold every letter, so the login is encoded. This doesn't hide it. */
const encode = (login: string) => btoa(String.fromCharCode(...new TextEncoder().encode(login)));

export interface Difficulties {
  /** From 0 to 100 for each keyword, in lower case. Those DataForSEO has nothing for are missing. */
  scores: Map<string, number>;
  /** What was charged in US dollars, or null if it didn't say. */
  cost: number | null;
}

/** Never retried, because each try is charged for. `login` is "login:password". */
export async function getDifficulty(keywords: string[], country: string, login: string, signal?: AbortSignal): Promise<Difficulties> {
  const res = await request(`${PROXY_BASE}/difficulty/check`, {
    service: "DataForSEO",
    method: "POST",
    headers: { "Content-Type": "application/json", "X-DataForSEO-Login": encode(login) },
    body: JSON.stringify({ country, keywords }),
    timeoutMs: 55_000,
    signal,
  });
  const body = isRecord(res.json) ? res.json : {};
  if (!res.ok || !Array.isArray(body.found)) throw new DataForSeoError(isText(body.error) ? body.error : "unreachable");
  const scores = body.found.flatMap((item): [string, number][] =>
    Array.isArray(item) && isText(item[0]) && isNumber(item[1]) && item[1] >= 0 && item[1] <= 100 ? [[item[0].toLowerCase(), item[1]]] : [],
  );
  return { scores: new Map(scores), cost: isNumber(body.cost) ? body.cost : null };
}

const MAYBE_CHARGED = " DataForSEO may still have charged for it, so check your balance there before trying again.";

const MESSAGES: Record<string, string> = {
  login: "DataForSEO rejected that login. Use the API login and API password from its API Access page, not the password for its website.",
  funds: "Your DataForSEO balance is too low. Add funds in your DataForSEO account, then try again.",
  "daily-limit": "Your DataForSEO account has reached the daily spending limit set in its settings.",
  address: "Your DataForSEO account only allows certain IP addresses, and this site's server isn't one of them.",
  limit: "DataForSEO is limiting requests right now. Wait a minute and try again.",
  "bad-request": "DataForSEO couldn't use one of those keywords. Use the filters to leave out any with unusual symbols, then try again.",
  "not-allowed": "This site isn't allowed to use the API proxy (check ALLOWED_ORIGINS).",
  unreachable: `DataForSEO couldn't be reached, or didn't answer in time.${MAYBE_CHARGED}`,
};

export function explainDataForSeoError(err: unknown): string {
  if (err instanceof ConnectionError && err.timedOut) return `DataForSEO took too long to answer.${MAYBE_CHARGED}`;
  return (err instanceof DataForSeoError && MESSAGES[err.code]) || messageOf(err);
}
