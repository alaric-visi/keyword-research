import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { googleSettings } from "../../server/google-settings.ts";
import { handleProxyRequest } from "../../server/proxy.ts";
import { open, seal } from "../../server/sealed-cookie.ts";

const SITE = "https://studio.example";
const ENV = {
  GOOGLE_CLIENT_ID: "client",
  GOOGLE_CLIENT_SECRET: "client-secret",
  SESSION_KEY: Buffer.alloc(32, 7).toString("base64"),
  ALLOWED_EMAILS: "Owner@example.com",
  SITE_URL: SITE,
};
const SCOPE = "openid https://www.googleapis.com/auth/webmasters.readonly";

const own = { "Sec-Fetch-Site": "same-origin" };
const call = (name: string, headers: Record<string, string> = own, body?: object) =>
  handleProxyRequest(
    new Request(`http://localhost/api/keyword-research/google/${name}`, { headers: body ? { Origin: SITE, ...headers } : headers, ...(body && { method: "POST", body: JSON.stringify(body) }) }),
    ["https://listed.example"],
  );

const idToken = (claims: object) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.x`;
/** "name=value" of each cookie, ready to send back. */
const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]);
const outcome = (res: Response) => new URL(res.headers.get("Location")!).searchParams.get("google");

type Reply = [status: number, body: object];
/** Answers each Google address in turn; anything unexpected fails the test. */
function google(replies: { token?: Reply; revoke?: Reply; api?: Reply }) {
  const spy = vi.fn(async (url: string | URL, _init?: RequestInit) => {
    const kind = String(url).endsWith("/token") ? "token" : String(url).endsWith("/revoke") ? "revoke" : "api";
    const reply = replies[kind];
    if (!reply) throw new Error(`Unexpected request to ${url}`);
    return new Response(JSON.stringify(reply[1]), { status: reply[0] });
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

/** Goes to Google and comes back. `change` alters what Google says about the visitor. */
async function signIn(change: { claims?: object; token?: object; query?: Record<string, string>; cookie?: string } = {}) {
  const started = await call("start");
  const sent = new URL(started.headers.get("Location")!).searchParams;
  const claims = { iss: "https://accounts.google.com", aud: "client", exp: Date.now() / 1000 + 600, nonce: sent.get("nonce"), email: "owner@example.com", email_verified: true, ...change.claims };
  const spy = google({ token: [200, { refresh_token: `refresh-${Math.random()}`, access_token: "access-0", scope: SCOPE, id_token: idToken(claims), ...change.token }], revoke: [200, {}] });
  const query = new URLSearchParams({ state: sent.get("state")!, code: "code-1", ...change.query });
  // Google sends the visitor from its own site.
  const res = await call(`callback?${query}`, { "Sec-Fetch-Site": "cross-site", Cookie: change.cookie ?? cookiesOf(started)[0] });
  return { sent, res, spy, started };
}

const connected = async () => ({ ...own, Cookie: cookiesOf((await signIn()).res).find((c) => c.startsWith("__Host-kx-google="))! });
const asked = { report: "searches", site: "sc-domain:example.com", from: "2026-11-01", to: "2026-11-28" };

beforeEach(() => {
  for (const [name, value] of Object.entries(ENV)) vi.stubEnv(name, value);
  return () => vi.unstubAllEnvs();
});

describe("settings", () => {
  it("needs every one of them", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(googleSettings(ENV)).not.toBeNull();
    for (const name of Object.keys(ENV)) expect(googleSettings({ ...ENV, [name]: "" }), name).toBeNull();
    expect(googleSettings({ ...ENV, SESSION_KEY: "short" })).toBeNull();
    expect(googleSettings({ ...ENV, SITE_URL: "http://studio.example" })).toBeNull();
  });
  it("uses Netlify's address, and a pretend Google only on this computer", () => {
    expect(googleSettings({ ...ENV, SITE_URL: undefined, URL: "https://main.netlify.app" })?.site).toBe("https://main.netlify.app");
    const tokenUrl = (SITE_URL: string) => googleSettings({ ...ENV, SITE_URL, GOOGLE_TEST_URL: "http://localhost:1" })?.urls.token;
    expect(tokenUrl(SITE)).toBe("https://oauth2.googleapis.com/token");
    expect(tokenUrl("http://localhost:8765")).toBe("http://localhost:1/token");
  });
  it("says so when it's off, and does nothing else", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(await (await call("status")).json()).toEqual({ available: false });
    expect((await call("start")).status).toBe(404);
  });
});

describe("sealed cookies", () => {
  const kind = { name: "a", maxAgeSeconds: 60, sameSite: "Lax" } as const;
  const key = Buffer.alloc(32, 1);
  const sealed = seal({ secret: "refresh" }, kind, key, 0);
  it("opens what it sealed", () => {
    expect(open(sealed, kind, key, 59_000)).toEqual({ secret: "refresh" });
    expect(Buffer.from(sealed, "base64url").toString("latin1")).not.toContain("refresh");
  });
  it("refuses anything altered, expired, renamed or sealed with another key", () => {
    const flipped = Buffer.from(sealed, "base64url");
    flipped[20] ^= 1;
    expect(open(flipped.toString("base64url"), kind, key, 0)).toBeNull();
    expect(open(sealed, kind, key, 60_000)).toBeNull();
    expect(open(sealed, { ...kind, name: "b" }, key, 0)).toBeNull();
    expect(open(sealed, kind, Buffer.alloc(32, 2), 0)).toBeNull();
    for (const bad of [null, "", "x", "!!"]) expect(open(bad, kind, key, 0)).toBeNull();
  });
});

describe("signing in", () => {
  it("asks for read-only access, with one-time values", async () => {
    const { sent, spy } = await signIn();
    expect(sent.get("scope")).toBe("openid email https://www.googleapis.com/auth/webmasters.readonly");
    expect(sent.get("redirect_uri")).toBe(`${SITE}/api/keyword-research/google/callback`);
    const form = new URLSearchParams(String(spy.mock.calls[0][1]?.body));
    expect(createHash("sha256").update(form.get("code_verifier")!).digest("base64url")).toBe(sent.get("code_challenge"));
    expect((await signIn()).sent.get("state")).not.toBe(sent.get("state"));
  });
  it("keeps the connection in a cookie scripts and other sites can't use", async () => {
    const { res } = await signIn();
    expect(outcome(res)).toBe("connected");
    const [cleared, kept] = res.headers.getSetCookie();
    expect(cleared).toMatch(/^__Host-kx-google-start=;.*Max-Age=0/);
    expect(kept).toMatch(/^__Host-kx-google=[\w-]+; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure$/);
    expect(kept.length).toBeLessThan(4096);
  });
  it("refuses a sign-in that began somewhere else, before contacting Google", async () => {
    const other = await signIn();
    for (const change of [{ query: { state: "guess" } }, { cookie: "" }, { cookie: cookiesOf(other.started)[0] }, { cookie: "__Host-kx-google-start=forged" }]) {
      const { res, spy } = await signIn(change);
      expect(outcome(res)).toBe("expired");
      expect(spy).not.toHaveBeenCalled();
    }
  });
  it("can't pass the connection cookie off as the start of a sign-in", async () => {
    const value = (await connected()).Cookie.split("=")[1];
    expect(outcome((await signIn({ cookie: `__Host-kx-google-start=${value}` })).res)).toBe("expired");
  });
  it.each([
    ["another app", { aud: "other" }],
    ["another sign-in", { nonce: "other" }],
    ["another issuer", { iss: "https://evil.example" }],
    ["the past", { exp: 1 }],
    ["an unverified address", { email_verified: false }],
  ])("refuses an identity from %s, and cancels the access", async (_which, claims) => {
    const { res, spy } = await signIn({ claims });
    expect(outcome(res)).toBe("failed");
    expect(cookiesOf(res)).toEqual(["__Host-kx-google-start="]);
    expect(String(spy.mock.calls[1][0])).toContain("/revoke");
  });
  it("turns away people who aren't on the list", async () => {
    const { res, spy } = await signIn({ claims: { email: "stranger@example.com" } });
    expect(outcome(res)).toBe("not-allowed");
    expect(spy).toHaveBeenCalledTimes(2);
    vi.stubEnv("ALLOWED_EMAILS", "*");
    expect(outcome((await signIn({ claims: { email: "stranger@example.com" } })).res)).toBe("connected");
  });
  it("logs why Google refused, without the details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const started = await call("start");
    google({ token: [401, { error: "invalid_client", error_description: "secret" }] });
    const state = new URL(started.headers.get("Location")!).searchParams.get("state");
    expect(outcome(await call(`callback?state=${state}&code=x`, { Cookie: cookiesOf(started)[0] }))).toBe("failed");
    expect(log.mock.calls).toEqual([["Google gave no token:", "401 invalid_client"]]);
  });
  it("notices when access was refused or its box unticked", async () => {
    expect(outcome((await signIn({ query: { error: "access_denied" } })).res)).toBe("declined");
    expect(outcome((await signIn({ token: { scope: "openid" } })).res)).toBe("declined");
    expect(outcome((await signIn({ token: { refresh_token: undefined } })).res)).toBe("failed");
  });
});

describe("who may ask", () => {
  it("only lets this site's own pages in, even past the list of other websites", async () => {
    const spy = google({});
    const elsewhere: Record<string, string>[] = [{ Origin: "https://listed.example" }, { "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }];
    for (const headers of elsewhere) {
      for (const name of ["start", "status", "sites"]) expect((await call(name, headers)).status, name).toBe(403);
    }
    for (const Origin of ["https://listed.example", "null"]) {
      for (const name of ["report", "disconnect"]) expect((await call(name, { Origin }, asked)).status, name).toBe(403);
    }
    expect(spy).not.toHaveBeenCalled();
  });
  it("only changes things on POST", async () => {
    expect((await call("disconnect")).status).toBe(405);
    expect((await call("report")).status).toBe(405);
    expect((await call("constructor")).status).toBe(404);
  });
  it("needs a connection, and stops trusting people taken off the list", async () => {
    google({});
    expect((await call("sites")).status).toBe(401);
    const headers = await connected();
    expect(await (await call("status", headers)).json()).toEqual({ available: true, email: "owner@example.com" });
    vi.stubEnv("ALLOWED_EMAILS", "someone@example.com");
    google({});
    expect((await call("sites", headers)).status).toBe(401);
  });
});

describe("reports", () => {
  const token: Reply = [200, { access_token: "access-1" }];
  const row = { keys: ["blue widgets"], clicks: 3, impressions: 40, ctr: 0.075, position: 7.123456 };

  it("runs a fixed report for one site, and trims the reply", async () => {
    const headers = await connected();
    const spy = google({ token, api: [200, { rows: [row, "junk"] }] });
    const res = await call("report", headers, { ...asked, page: "https://example.com/a", dimensions: ["device"], rowLimit: 25_000 });
    expect(await res.json()).toEqual({ rows: [["blue widgets", 3, 40, 7.12]], more: false });
    const [url, init] = spy.mock.calls[1];
    expect(url).toBe("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query");
    expect(JSON.parse(String(init?.body))).toEqual({
      startDate: "2026-11-01", endDate: "2026-11-28", dimensions: ["query"], rowLimit: 5000, startRow: 0,
      dimensionFilterGroups: [{ filters: [{ dimension: "page", operator: "equals", expression: "https://example.com/a" }] }],
    });
  });
  it("uses one short-lived token for several reports", async () => {
    const headers = await connected();
    const spy = google({ token, api: [200, {}] });
    await Promise.all([call("report", headers, asked), call("report", headers, asked), call("sites", headers)]);
    expect(spy.mock.calls.filter(([url]) => String(url).endsWith("/token"))).toHaveLength(1);
  });
  it.each([
    { report: "anything" }, { report: "constructor" }, { site: "" }, { site: ["a"] }, { from: "yesterday" }, { from: "2026-12-01" }, { start: -1 }, { start: 1.5 }, { start: 1e9 }, { page: 7 },
  ])("refuses %o without contacting Google", async (change) => {
    const headers = await connected();
    const spy = google({});
    expect((await call("report", headers, { ...asked, ...change })).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
  it("stops before a reply gets too big for Netlify", async () => {
    const headers = await connected();
    google({ token, api: [200, { rows: Array.from({ length: 5000 }, () => ({ ...row, keys: ["x".repeat(2000)] })) }] });
    const text = await (await call("report", headers, asked)).text();
    expect(text.length).toBeLessThan(5_000_000);
    expect(JSON.parse(text).more).toBe(true);
  });
  it("lists only sites the visitor has verified", async () => {
    const headers = await connected();
    google({ token, api: [200, { siteEntry: [{ siteUrl: "https://a.example/", permissionLevel: "siteFullUser" }, { siteUrl: "https://b.example/", permissionLevel: "siteUnverifiedUser" }] }] });
    expect(await (await call("sites", headers)).json()).toEqual({ sites: ["https://a.example/"] });
  });
  it.each<[string, Reply, number, string]>([
    ["a limit", [403, { error: { errors: [{ reason: "quotaExceeded" }] } }], 429, "limit"],
    ["too many requests", [429, {}], 429, "limit"],
    ["a site that's out of reach", [403, { error: { errors: [{ reason: "forbidden" }] } }], 403, "no-access"],
    ["the API being turned off", [403, { error: { errors: [{ reason: "accessNotConfigured" }] } }], 502, "api-off"],
    ["Google being down", [503, {}], 502, "unreachable"],
    ["a refused token", [401, {}], 401, "reconnect"],
  ])("explains %s", async (_what, api, status, error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const headers = await connected();
    google({ token, api });
    const res = await call("report", headers, asked);
    expect([res.status, await res.json()]).toEqual([status, { error }]);
    expect(res.headers.get("Retry-After")).toBe(["limit", "api-off"].includes(error) ? "900" : null);
    expect(res.headers.getSetCookie().length).toBe(error === "reconnect" ? 1 : 0);
  });
  it("gets a new token when the kept one is refused", async () => {
    const headers = await connected();
    let refused = 0;
    vi.stubGlobal("fetch", async (url: string) => (String(url).endsWith("/token") ? Response.json({ access_token: "access" }) : refused++ ? Response.json({ rows: [row] }) : Response.json({}, { status: 401 })));
    expect((await call("report", headers, asked)).status).toBe(200);
  });
  it("ends the connection when Google has cancelled it, but not when Google is only unreachable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const headers = await connected();
    google({ token: [500, {}] });
    expect((await call("sites", headers)).headers.getSetCookie()).toEqual([]);
    google({ token: [400, { error: "invalid_grant" }] });
    const res = await call("sites", headers);
    expect(res.status).toBe(401);
    expect(res.headers.getSetCookie()[0]).toContain("Max-Age=0");
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe("disconnecting", () => {
  it("tells Google and clears the cookie, even if Google can't be reached", async () => {
    const headers = await connected();
    const spy = google({ revoke: [200, {}] });
    const res = await call("disconnect", headers, {});
    expect(await res.json()).toEqual({ cancelled: true });
    expect(res.headers.getSetCookie()[0]).toMatch(/^__Host-kx-google=;.*Max-Age=0/);
    expect(String(spy.mock.calls[0][1]?.body)).toMatch(/^token=refresh-/);

    google({});
    const later = await call("disconnect", headers, {});
    expect(await later.json()).toEqual({ cancelled: false });
    expect(later.headers.getSetCookie()).toHaveLength(1);
  });
});

it("never puts tokens, secrets or addresses in logs or replies", async () => {
  const logs = (["error", "warn", "log"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
  const headers = await connected();
  const replies: string[] = [];
  for (const make of [() => google({ token: [400, { error: "invalid_client", error_description: "client-secret refresh-" }] }), () => google({}), () => google({ token: [200, { access_token: "access-9" }], api: [500, { error: "access-9" }] })]) {
    make();
    const res = await call("report", headers, asked);
    replies.push(await res.text(), JSON.stringify([...res.headers]));
  }
  expect(replies.join() + JSON.stringify(logs.map((l) => l.mock.calls))).not.toMatch(/client-secret|refresh-|access-9|owner@/);
});
