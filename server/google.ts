// Google Search Console: /api/keyword-research/google/*.
// Runs a fixed list of read-only reports for the visitor's own sites, and stores nothing.
// Unlike the rest of the proxy, only this site's own pages may use it, whatever ALLOWED_ORIGINS says.

import { fetchUpstream, json } from "./access.ts";
import { googleSettings, type GoogleSettings } from "./google-settings.ts";
import { accessTokenFor, ConnectionEnded, finishSignIn, forgetAccessToken, forgetConnection, GoogleUnreachable, readConnection, revoke, startSignIn, type Connection } from "./google-sign-in.ts";

const REPORT_TIMEOUT_MS = 25_000;
const LIMIT_WAIT_SECONDS = 15 * 60; // Google's own advice.
/** Netlify can't send more than 6 MB. */
const MAX_REPLY_CHARS = 4_500_000;
const MAX_START = 50_000;

/** What each report groups by, and how many rows it returns at a time. Keep in step with src/sources/google.ts. */
const REPORTS: Record<string, { dimensions: string[]; rows: number }> = {
  dates: { dimensions: ["date"], rows: 1000 },
  searches: { dimensions: ["query"], rows: 5000 },
  pages: { dimensions: ["page"], rows: 5000 },
  "searches-by-page": { dimensions: ["query", "page"], rows: 10_000 },
};

type ErrorCode = "off" | "not-connected" | "reconnect" | "no-access" | "api-off" | "limit" | "unreachable" | "bad-request" | "not-found";
const STATUS: Record<ErrorCode, number> = { off: 404, "not-connected": 401, reconnect: 401, "no-access": 403, "api-off": 502, limit: 429, unreachable: 502, "bad-request": 400, "not-found": 404 };
const fail = (error: ErrorCode, headers: Record<string, string> = {}) => json(STATUS[error], { error }, headers);

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isRecord) : []);

/** Browsers say where a request came from. Only this site's own pages, or a typed address, get past this. */
function isFromThisSite(req: Request, { site }: GoogleSettings): boolean {
  const origin = req.headers.get("Origin");
  if (req.method === "POST") return origin === site;
  const from = req.headers.get("Sec-Fetch-Site");
  return (origin === null || origin === site) && (from === null || from === "same-origin" || from === "none");
}

/** Google's own words for what went wrong, such as "quotaExceeded". */
const reasons = ({ error }: Json) => (isRecord(error) ? [...list(error.errors), ...list(error.details)].map(({ reason }) => String(reason)).join() : "");

/** Asks Search Console for something. Returns its reply, or the error to send the page. */
async function ask(settings: GoogleSettings, connection: Connection, path: string, body?: object, isRetry = false): Promise<Json | Response> {
  const token = await accessTokenFor(settings, connection);
  const res = await fetchUpstream(
    settings.urls.api + path,
    { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) },
    REPORT_TIMEOUT_MS,
  );
  const reply: unknown = await res?.json().catch(() => null);
  if (!res || !isRecord(reply)) return fail("unreachable");
  if (res.ok) return reply;
  if (res.status === 401) {
    forgetAccessToken(connection);
    if (isRetry) throw new ConnectionEnded();
    return ask(settings, connection, path, body, true); // The kept token may only be stale.
  }
  const why = reasons(reply);
  if (res.status === 429 || /quota|rateLimit/i.test(why)) return fail("limit", { "Retry-After": String(LIMIT_WAIT_SECONDS) });
  if (/accessNotConfigured|SERVICE_DISABLED/.test(why)) {
    console.error("The Search Console API is turned off in the Google Cloud project.");
    return fail("api-off", { "Retry-After": String(LIMIT_WAIT_SECONDS) }); // Trying again won't help.
  }
  if (res.status === 403 || res.status === 404) return fail("no-access");
  return fail(res.status >= 500 ? "unreachable" : "bad-request");
}

async function sites(settings: GoogleSettings, connection: Connection): Promise<Response> {
  const reply = await ask(settings, connection, "/sites");
  if (reply instanceof Response) return reply;
  const verified = list(reply.siteEntry).filter((s) => typeof s.siteUrl === "string" && s.permissionLevel !== "siteUnverifiedUser");
  return json(200, { sites: verified.map((s) => s.siteUrl) });
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v));
const isShortText = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 2048;

async function report(settings: GoogleSettings, connection: Connection, req: Request): Promise<Response> {
  const asked: unknown = await req.json().catch(() => null);
  if (!isRecord(asked)) return fail("bad-request");
  const { site, from, to, page, start = 0 } = asked;
  const kind = Object.hasOwn(REPORTS, String(asked.report)) ? REPORTS[String(asked.report)] : null;
  if (!kind || !isShortText(site) || !isDay(from) || !isDay(to) || from > to) return fail("bad-request");
  if (page !== undefined && !isShortText(page)) return fail("bad-request");
  if (!Number.isInteger(start) || Number(start) < 0 || Number(start) > MAX_START) return fail("bad-request");

  const reply = await ask(settings, connection, `/sites/${encodeURIComponent(site)}/searchAnalytics/query`, {
    startDate: from,
    endDate: to,
    dimensions: kind.dimensions,
    rowLimit: kind.rows,
    startRow: start,
    ...(page && { dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: page }] }] }),
  });
  if (reply instanceof Response) return reply;

  // Lists instead of named fields, because there may be thousands. The click rate can be worked out from the rest.
  const rows: unknown[][] = [];
  const found = list(reply.rows);
  let size = 0;
  for (const { keys, clicks, impressions, position } of found) {
    if (!Array.isArray(keys)) continue;
    const row = [...keys.map(String), Number(clicks) || 0, Number(impressions) || 0, Number(Number(position).toFixed(2)) || 0];
    size += JSON.stringify(row).length;
    if (size > MAX_REPLY_CHARS) break;
    rows.push(row);
  }
  return json(200, { rows, more: found.length === kind.rows || rows.length < found.length });
}

async function disconnect(settings: GoogleSettings, connection: Connection | null): Promise<Response> {
  const cancelled = connection ? await revoke(settings, connection.refreshToken) : true;
  return json(200, { cancelled }, { "Set-Cookie": forgetConnection(settings) });
}

const METHOD: Record<string, "GET" | "POST"> = { start: "GET", callback: "GET", status: "GET", sites: "GET", report: "POST", disconnect: "POST" };

export async function handleGoogle(name: string, req: Request): Promise<Response> {
  const settings = googleSettings();
  if (!Object.hasOwn(METHOD, name)) return fail("not-found");
  if (!settings) return name === "status" ? json(200, { available: false }) : fail("off");
  if (req.method !== METHOD[name]) return json(405, { error: "Method not allowed" }, { Allow: METHOD[name] });
  // The visitor arrives here from Google's site. The state value proves the sign-in began on this one.
  if (name === "callback") return finishSignIn(new URL(req.url).searchParams, req.headers, settings);
  if (!isFromThisSite(req, settings)) return json(403, { error: "Origin not allowed" });
  if (name === "start") return startSignIn(settings);

  const connection = readConnection(req.headers, settings);
  if (name === "status") return json(200, { available: true, email: connection?.email ?? null });
  if (name === "disconnect") return disconnect(settings, connection);
  if (!connection) return fail("not-connected");
  try {
    return await (name === "sites" ? sites(settings, connection) : report(settings, connection, req));
  } catch (err) {
    if (err instanceof ConnectionEnded) return fail("reconnect", { "Set-Cookie": forgetConnection(settings) });
    if (err instanceof GoogleUnreachable) return fail("unreachable");
    throw err;
  }
}
