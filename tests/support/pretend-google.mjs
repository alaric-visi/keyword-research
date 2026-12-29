// A pretend Google for the tests: its sign-in page, its token service and Search Console.
// The site asked about decides what happens, so each problem can be tried on purpose.
//
// To try the Google screens by hand, without a Google account, see GOOGLE-SETUP.md.
import { createHash } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.PRETEND_GOOGLE_PORT || 18766);
const DAY = 86_400_000;
const SCOPE = "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/webmasters.readonly";
const SITES = ["https://example.com/", "sc-domain:big.example", "https://quiet.example/", "https://new.example/", "https://limit.example/", "https://down.example/", "https://ended.example/", "https://removed.example/"];

const codes = new Map();
const refreshTokens = new Map(); // To the access tokens each has given.
let made = 0;

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const latest = () => day(Date.now() - 3 * DAY);
const figures = (keys, clicks, impressions, position) => ({ keys, clicks, impressions, ctr: clicks / impressions, position });
const quotaError = { error: { code: 403, message: "Quota exceeded", errors: [{ reason: "quotaExceeded" }] } };

/** Made-up searches. The earlier period has different figures, so some rise and some fall. */
function searchesOf(site, isEarlier) {
  if (site.includes("big")) return Array.from({ length: 6200 }, (_, i) => [`search number ${i + 1}`, Math.max(0, 900 - i), 9000 - i, 1 + (i % 600) / 10]);
  return isEarlier
    ? [["example shop", 90, 200, 1.1], ["blue widgets", 10, 200, 9], ["widget repair", 20, 900, 6], ["widget hire", 6, 300, 5]]
    : [["example shop", 100, 210, 1.2], ["blue widgets", 12, 800, 7.4], ["widget repair", 9, 400, 12.3], ["widget sizes", 4, 300, 15.8]];
}

function rowsFor(site, { dimensions, startDate, endDate, startRow = 0, rowLimit, dimensionFilterGroups }) {
  if (site.includes("quiet")) return [];
  const page = dimensionFilterGroups?.[0].filters[0].expression;
  if (page?.includes("missing")) return [];
  const isEarlier = Date.parse(endDate) < Date.parse(latest()) - 20 * DAY;
  const kind = dimensions.join();
  let rows;
  if (kind === "date") {
    rows = [];
    const first = Math.max(Date.parse(startDate), site.includes("new") ? Date.now() - 35 * DAY : 0);
    for (let t = first; day(t) <= endDate && day(t) <= latest(); t += DAY) rows.push(figures([day(t)], 5, 100 + (Math.round(t / DAY) % 7) * 10, 8));
  } else if (kind === "query") rows = searchesOf(site, isEarlier).map(([q, ...f]) => figures([q], ...f));
  else if (kind === "page") rows = [["", 80, 900, 4], ["widgets", 30, 700, 8], ["blog/blue-widgets", 15, isEarlier ? 900 : 450, 11]].map(([p, ...f]) => figures([`https://example.com/${p}`], ...f));
  else
    rows = [
      ["blue widgets", "widgets", 8, 480, 7], ["blue widgets", "blog/blue-widgets", 4, 300, 8], ["blue widgets", "contact", 0, 20, 40],
      ["example shop", "", 90, 150, 1], ["example shop", "about", 10, 60, 2],
      ["widget repair", "repair", 5, 300, 12], ["widget repair", "repair#prices", 4, 100, 13],
    ].map(([q, p, ...f]) => figures([q, `https://example.com/${p}`], ...f));
  return rows.slice(startRow, startRow + rowLimit);
}

const idToken = (claims) => ["{}", JSON.stringify(claims), "signature"].map((part) => Buffer.from(part).toString("base64url")).join(".");

function token(form) {
  if (form.get("client_secret") !== "test-secret") return [401, { error: "invalid_client" }];
  if (form.get("grant_type") === "refresh_token") {
    const given = refreshTokens.get(form.get("refresh_token"));
    if (!given) return [400, { error: "invalid_grant" }];
    const access = `access-${++made}`;
    given.add(access);
    return [200, { access_token: access, expires_in: 3600 }];
  }
  const code = codes.get(form.get("code"));
  codes.delete(form.get("code")); // Each works once.
  const challenge = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
  if (!code || code.challenge !== challenge || code.redirect !== form.get("redirect_uri")) return [400, { error: "invalid_grant" }];
  const refresh = `refresh-${++made}`;
  refreshTokens.set(refresh, new Set());
  const claims = { iss: "https://accounts.google.com", aud: code.client, exp: Date.now() / 1000 + 3600, nonce: code.nonce, email: code.email, email_verified: true };
  return [200, { access_token: `access-${++made}`, refresh_token: refresh, scope: code.untick ? "openid" : SCOPE, id_token: idToken(claims) }];
}

function signInPage(query) {
  const back = (more) => {
    const url = new URL(query.get("redirect_uri"));
    for (const [k, v] of Object.entries({ state: query.get("state"), ...more })) url.searchParams.set(k, v);
    return url.href;
  };
  const allow = (email, untick = false) => {
    const code = `code-${++made}`;
    codes.set(code, { email, untick, nonce: query.get("nonce"), challenge: query.get("code_challenge"), client: query.get("client_id"), redirect: query.get("redirect_uri") });
    return back({ code });
  };
  const link = (text, href) => `<p><a href="${href.replace(/&/g, "&amp;")}">${text}</a></p>`;
  return `<!doctype html><title>Pretend Google</title><h1>Pretend Google</h1>${link("Allow", allow("owner@example.com"))}${link("Allow as someone else", allow("stranger@example.com"))}${link("Allow, but untick Search Console", allow("owner@example.com", true))}${link("Cancel", back({ error: "access_denied" }))}`;
}

function api(path, authorization, body) {
  const access = authorization?.replace("Bearer ", "");
  if (![...refreshTokens.values()].some((given) => given.has(access))) return [401, { error: { code: 401 } }];
  if (path === "/sites") return [200, { siteEntry: [...SITES.map((siteUrl) => ({ siteUrl, permissionLevel: "siteOwner" })), { siteUrl: "https://unverified.example/", permissionLevel: "siteUnverifiedUser" }] }];
  const site = decodeURIComponent(path.split("/")[2]);
  if (site.includes("limit")) return [403, quotaError];
  if (site.includes("down")) return [503, { error: { code: 503 } }];
  if (site.includes("ended")) return [401, { error: { code: 401 } }];
  if (site.includes("removed")) return [403, { error: { code: 403, errors: [{ reason: "forbidden" }] } }];
  return [200, { rows: rowsFor(site, JSON.parse(body)) }];
}

http
  .createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { pathname, searchParams } = new URL(req.url, `http://localhost:${PORT}`);
    if (pathname === "/sign-in") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(signInPage(searchParams));
    }
    let answer = [200, {}];
    if (pathname === "/token") answer = token(new URLSearchParams(body));
    else if (pathname === "/revoke") answer = [refreshTokens.delete(new URLSearchParams(body).get("token")) ? 200 : 400, {}];
    else if (pathname.startsWith("/api/")) answer = api(pathname.slice(4), req.headers.authorization, body);
    res.writeHead(answer[0], { "Content-Type": "application/json" });
    res.end(JSON.stringify(answer[1]));
  })
  .listen(PORT, () => console.log(`Pretend Google on http://localhost:${PORT}`));
