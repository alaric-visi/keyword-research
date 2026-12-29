// Client for this site's own Google Search Console service (server/google.ts).
// Google's tokens stay on the server; this page only ever sees figures.

import { isRecord, isText, texts } from "../core/guards";
import { messageOf, request } from "../core/http";
import type { DateFigures, PageFigures, QueryPageFigures } from "../core/site-period";
import type { QueryTotals } from "../core/site-queries";
import { PROXY_BASE } from "./proxy-url";

const BASE = `${PROXY_BASE}/google`;
/** A page of this site that sends the visitor to Google. */
export const CONNECT_URL = `${BASE}/start`;

class GoogleError extends Error {
  constructor(readonly code: string) {
    super("Google Search Console couldn't answer. Try again in a moment.");
    this.name = "GoogleError";
  }
}

async function call(name: string, body?: object, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const res = await request(`${BASE}/${name}`, {
    service: "Google Search Console",
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    retries: 1,
    timeoutMs: 30_000,
    signal,
  });
  if (res.ok && isRecord(res.json)) return res.json;
  throw new GoogleError(isRecord(res.json) && isText(res.json.error) ? res.json.error : "unreachable");
}

export interface GoogleStatus {
  /** False when this server has no Google settings. */
  available: boolean;
  email: string | null;
}

export async function getGoogleStatus(): Promise<GoogleStatus> {
  const { available, email } = await call("status");
  return { available: available === true, email: isText(email) ? email : null };
}

/** Resolves to false when the cookie is gone but Google couldn't be told. */
export const disconnectGoogle = async () => (await call("disconnect", {})).cancelled === true;

export const getGoogleSites = async (signal?: AbortSignal) => texts((await call("sites", undefined, signal)).sites);

export interface ReportRequest {
  site: string;
  /** Dates as yyyy-mm-dd, both included. */
  from: string;
  to: string;
  /** Only searches that showed this page. */
  page?: string;
  /** How many rows to skip, to load more. */
  start?: number;
}

export interface Report<T> {
  rows: T[];
  /** There may be further rows. */
  more: boolean;
}

/** Each row is a list: the names asked for, then clicks, impressions and average position. */
async function report<T>(kind: string, names: number, build: (names: string[], figures: { clicks: number; impressions: number; position: number }) => T, asked: ReportRequest, signal?: AbortSignal): Promise<Report<T>> {
  const { rows, more } = await call("report", { report: kind, ...asked }, signal);
  const built = (Array.isArray(rows) ? rows : []).flatMap((row) => {
    if (!Array.isArray(row) || row.length !== names + 3) return [];
    const [clicks, impressions, position] = row.slice(names).map((n) => Number(n) || 0);
    return [build(row.slice(0, names).map(String), { clicks, impressions, position })];
  });
  return { rows: built, more: more === true };
}

const withCtr = <T extends { clicks: number; impressions: number }>(figures: T) => ({ ...figures, ctr: figures.impressions ? figures.clicks / figures.impressions : 0 });

export const getDates = (asked: ReportRequest, signal?: AbortSignal) => report<DateFigures>("dates", 1, ([date], f) => ({ date, ...f }), asked, signal);
export const getSearches = (asked: ReportRequest, signal?: AbortSignal) => report<QueryTotals>("searches", 1, ([query], f) => ({ query, ...withCtr(f) }), asked, signal);
export const getPages = (asked: ReportRequest, signal?: AbortSignal) => report<PageFigures>("pages", 1, ([page], f) => ({ page, ...withCtr(f) }), asked, signal);
export const getSearchesByPage = (asked: ReportRequest, signal?: AbortSignal) => report<QueryPageFigures>("searches-by-page", 2, ([query, page], f) => ({ query, page, ...f }), asked, signal);

const MESSAGES: Record<string, string> = {
  "not-connected": "Connect Google Search Console first.",
  reconnect: "Google ended the connection. Connect again to carry on.",
  "no-access": "This Google account can't see that site in Search Console. Check that it still has access.",
  "api-off": "The Search Console API is turned off for this site. Its owner can turn it on in the Google Cloud console.",
  limit: "Google's limit for this site was reached. Try again in about 15 minutes.",
  "bad-request": "Google couldn't use that request. Check the page address, which must be exactly as it appears in Google.",
  off: "Google Search Console isn't set up on this server.",
};

export const explainGoogleError = (err: unknown) => (err instanceof GoogleError && MESSAGES[err.code]) || messageOf(err);

export const NOT_CONNECTED = MESSAGES["not-connected"];

/** Whether the visitor has to connect again. */
export const needsConnection = (err: unknown) => err instanceof GoogleError && (err.code === "reconnect" || err.code === "not-connected");
