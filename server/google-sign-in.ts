// Signing in with Google, and turning the long-lived token in the cookie into short-lived ones.
// Tokens never reach the page, and nothing here logs them.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { fetchUpstream } from "./access.ts";
import type { GoogleSettings } from "./google-settings.ts";
import { cookieHeader, open, readCookie, seal, type CookieKind } from "./sealed-cookie.ts";

const SEARCH_CONSOLE = "https://www.googleapis.com/auth/webmasters.readonly";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

const DAY = 86_400;
/** The connection itself. */
const CONNECTION: CookieKind = { name: "kx-google", maxAgeSeconds: 30 * DAY, sameSite: "Strict" };
/** Lasts only while the visitor is on Google's page. */
const STARTED: CookieKind = { name: "kx-google-start", maxAgeSeconds: 600, sameSite: "Lax" };

export interface Connection {
  refreshToken: string;
  email: string;
}

/** What the page is told after coming back from Google. Keep in step with src/features/my-site/google-connection.ts. */
type Outcome = "connected" | "declined" | "expired" | "not-allowed" | "failed";

/** Google no longer accepts the connection, so the visitor has to connect again. */
export class ConnectionEnded extends Error {}
export class GoogleUnreachable extends Error {}

export const callbackUrl = ({ site }: GoogleSettings) => `${site}/api/keyword-research/google/callback`;

const random = () => randomBytes(32).toString("base64url");
const sha256 = (text: string) => createHash("sha256").update(text).digest("base64url");
const isSame = (a: string, b: string) => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

function redirect(to: string, cookies: string[]): Response {
  const headers = new Headers({ Location: to, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

export const forgetConnection = ({ secure }: GoogleSettings) => cookieHeader(CONNECTION, "", secure);

export function readConnection(headers: Headers, { sessionKey, secure, isAllowed }: GoogleSettings): Connection | null {
  const saved = open(readCookie(headers, CONNECTION, secure), CONNECTION, sessionKey);
  if (typeof saved?.refreshToken !== "string" || typeof saved.email !== "string") return null;
  return isAllowed(saved.email) ? { refreshToken: saved.refreshToken, email: saved.email } : null;
}

/** Sends the visitor to Google's own page. */
export function startSignIn(settings: GoogleSettings): Response {
  const started = { state: random(), nonce: random(), verifier: random() };
  const url = new URL(settings.urls.signIn);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: callbackUrl(settings),
    response_type: "code",
    scope: `openid email ${SEARCH_CONSOLE}`,
    access_type: "offline",
    // Google only gives a long-lived token when it asks for consent.
    prompt: "select_account consent",
    state: started.state,
    nonce: started.nonce,
    code_challenge: sha256(started.verifier),
    code_challenge_method: "S256",
  }).toString();
  return redirect(url.href, [cookieHeader(STARTED, seal(started, STARTED, settings.sessionKey), settings.secure)]);
}

type Json = Record<string, unknown>;

/** Google's answer from its token service. Null when it couldn't be reached. */
async function askForToken(settings: GoogleSettings, fields: Record<string, string>): Promise<{ status: number; body: Json } | null> {
  const res = await fetchUpstream(settings.urls.token, {
    method: "POST",
    body: new URLSearchParams({ client_id: settings.clientId, client_secret: settings.clientSecret, ...fields }),
  });
  const body: unknown = await res?.json().catch(() => null);
  const reply = res && typeof body === "object" && body !== null ? { status: res.status, body: body as Json } : null;
  // Google's error code only, such as "invalid_client". The rest could identify someone. A cancelled connection is normal.
  if (reply?.status !== 200 && reply?.body.error !== "invalid_grant") console.error("Google gave no token:", reply ? `${reply.status} ${String(reply.body.error).slice(0, 40)}` : "no reply");
  return reply;
}

/**
 * The email address in Google's ID token, or null if the token isn't for this sign-in.
 * It came straight from Google over https, so its signature doesn't need checking.
 */
function emailFrom(idToken: unknown, clientId: string, nonce: string): string | null {
  try {
    const claims: Json = JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8"));
    const valid = ISSUERS.includes(String(claims.iss)) && claims.aud === clientId && Number(claims.exp) * 1000 > Date.now() && claims.nonce === nonce && claims.email_verified === true;
    return valid && typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}

export async function revoke({ urls }: GoogleSettings, token: string): Promise<boolean> {
  accessTokens.delete(sha256(token));
  const res = await fetchUpstream(urls.revoke, { method: "POST", body: new URLSearchParams({ token }) });
  return res !== null && (res.ok || res.status === 400); // 400 means Google had already cancelled it.
}

/** Receives the visitor back from Google. */
export async function finishSignIn(query: URLSearchParams, headers: Headers, settings: GoogleSettings): Promise<Response> {
  const { sessionKey, secure, site, clientId } = settings;
  const finish = (outcome: Outcome, ...cookies: string[]) => redirect(`${site}/?google=${outcome}`, [cookieHeader(STARTED, "", secure), ...cookies]);

  const started = open(readCookie(headers, STARTED, secure), STARTED, sessionKey);
  if (!started || !isSame(query.get("state") ?? "", String(started.state))) return finish("expired");
  if (query.has("error")) return finish(query.get("error") === "access_denied" ? "declined" : "failed");

  const reply = await askForToken(settings, {
    grant_type: "authorization_code",
    code: query.get("code") ?? "",
    code_verifier: String(started.verifier),
    redirect_uri: callbackUrl(settings),
  });
  const { refresh_token: refreshToken, scope, id_token: idToken } = reply?.status === 200 ? reply.body : {};
  if (typeof refreshToken !== "string") return finish("failed");

  const refuse = async (outcome: Outcome) => {
    await revoke(settings, refreshToken);
    return finish(outcome);
  };
  const email = emailFrom(idToken, clientId, String(started.nonce));
  if (!email) return refuse("failed");
  if (!settings.isAllowed(email)) return refuse("not-allowed");
  if (!String(scope).split(" ").includes(SEARCH_CONSOLE)) return refuse("declined"); // Its box can be unticked.

  const connection: Connection = { refreshToken, email };
  return finish("connected", cookieHeader(CONNECTION, seal(connection, CONNECTION, sessionKey), secure));
}

/** Short-lived tokens, kept so that each report doesn't need a new one. Lost on restart, which is harmless. */
const accessTokens = new Map<string, { token: Promise<string>; expires: number }>();
const MAX_KEPT = 500;
/** Google's last an hour; this leaves room for a slow report. */
const KEEP_MS = 50 * 60_000;

async function newAccessToken(settings: GoogleSettings, refreshToken: string): Promise<string> {
  const reply = await askForToken(settings, { grant_type: "refresh_token", refresh_token: refreshToken });
  if (reply?.body.error === "invalid_grant") throw new ConnectionEnded();
  if (reply?.status !== 200 || typeof reply.body.access_token !== "string") throw new GoogleUnreachable();
  return reply.body.access_token;
}

export function accessTokenFor(settings: GoogleSettings, { refreshToken }: Connection): Promise<string> {
  const id = sha256(refreshToken);
  const kept = accessTokens.get(id);
  if (kept && kept.expires > Date.now()) return kept.token;
  const token = newAccessToken(settings, refreshToken);
  accessTokens.delete(id);
  accessTokens.set(id, { token, expires: Date.now() + KEEP_MS });
  if (accessTokens.size > MAX_KEPT) accessTokens.delete(accessTokens.keys().next().value!); // The oldest.
  token.catch(() => forgetAccessToken({ refreshToken }));
  return token;
}

export const forgetAccessToken = ({ refreshToken }: Pick<Connection, "refreshToken">) => void accessTokens.delete(sha256(refreshToken));
