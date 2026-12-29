import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { handleProxyRequest } from "../../server/proxy.ts";
import { createRateLimiter, LIMIT, visitorId, WINDOW_MS } from "../../server/rate-limit.ts";
import { SECURITY_HEADERS } from "../../server/security-headers.ts";
import { resolveStatic } from "../../server/static-path.ts";

const KEY = "secret-bing-key";
const call = (p: string, init: RequestInit = {}) =>
  handleProxyRequest(new Request(`http://localhost/api/keyword-research${p}`, init), ["https://allowed.example"]);
const upstream = (make: () => Promise<Response>) => {
  const spy = vi.fn((_url: string | URL, _init?: RequestInit) => make());
  vi.stubGlobal("fetch", spy);
  return spy;
};
const fine = async () => new Response('["q",[]]');

describe("who may call the proxy", () => {
  it.each([
    ["another website", { Origin: "https://evil.example" }],
    ["a sandboxed page", { Origin: "null" }],
    ["another website hiding its origin", { "Sec-Fetch-Site": "cross-site" }],
  ])("refuses %s without contacting the provider", async (_who, headers) => {
    const spy = upstream(fine);
    const res = await call("/suggest/google?q=a", { headers });
    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
  it("lets this site's own pages in", async () => {
    upstream(fine);
    expect((await call("/suggest/google?q=a", { headers: { "Sec-Fetch-Site": "same-origin" } })).status).toBe(200);
  });
  it("lets a listed site in", async () => {
    upstream(fine);
    const res = await call("/suggest/google?q=a", { headers: { Origin: "https://allowed.example", "Sec-Fetch-Site": "cross-site" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://allowed.example");
  });
  it("no longer answers at the older addresses", async () => {
    expect((await handleProxyRequest(new Request("http://localhost/api/suggest/google?q=a"), [])).status).toBe(404);
  });
  it("only accepts reads", async () => expect((await call("/suggest/google?q=a", { method: "DELETE" })).status).toBe(405));
  it.each(["/bing/constructor", "/bing/AddSite", "/suggest/toString?q=a", "/other"])("doesn't know %s", async (p) => {
    expect((await call(p, { headers: { "X-Bing-Api-Key": KEY } })).status).toBe(404);
  });
});

describe("Bing proxy", () => {
  const headers = { "X-Bing-Api-Key": KEY };
  it("forwards only the parameters each method takes", async () => {
    const spy = upstream(async () => new Response('{"d":[]}'));
    await call("/bing/GetQueryStats?siteUrl=https://a.test&extra=1&apikey=other", { headers });
    expect(Object.fromEntries(new URL(String(spy.mock.calls[0][0])).searchParams)).toEqual({ siteUrl: "https://a.test", apikey: KEY });
  });
  it("needs a key", async () => expect((await call("/bing/GetUserSites")).status).toBe(401));
  it("never repeats the key when Bing can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    upstream(async () => Promise.reject(new Error(`failed: ?apikey=${KEY}`)));
    const res = await call("/bing/GetUserSites", { headers });
    expect(res.status).toBe(502);
    expect((await res.text()) + JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });
  it("reports a reply that breaks off part-way", async () => {
    upstream(async () => new Response(new ReadableStream({ pull: (c) => c.error(new Error("stalled")) })));
    expect((await call("/bing/GetUserSites", { headers })).status).toBe(502);
  });
  it("passes on a provider's wait time", async () => {
    upstream(async () => new Response("{}", { status: 429, headers: { "Retry-After": "7" } }));
    expect((await call("/bing/GetUserSites", { headers })).headers.get("Retry-After")).toBe("7");
  });
});

describe("rate limiter", () => {
  it("counts each visitor separately and frees up as time passes", () => {
    const wait = createRateLimiter(2, 60_000);
    expect([wait("a", 0), wait("a", 1000), wait("a", 2000)]).toEqual([0, 0, 58]);
    expect(wait("b", 2000)).toBe(0);
    expect(wait("a", 60_001)).toBe(0);
  });
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:db8:1:2::9", "2001:db8:1:2"],
    ["2001:db8::9", "2001:db8:0:0"],
    ["::1", "0:0:0:0"],
    ["unknown", "unknown"],
  ])("counts %s as %s, because one visitor can use a whole IPv6 network", (address, id) => expect(visitorId(address)).toBe(id));
});

describe("resolveStatic", () => {
  const root = path.resolve("/srv/dist");
  it("finds files inside the folder", () => expect(resolveStatic(root, "/assets/a.js")).toBe(path.join(root, "assets/a.js")));
  it.each(["/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/../dist-private/x", "/%", "/a%00.js"])("refuses %s", (p) => {
    expect(resolveStatic(root, p)).toBeNull();
  });
});

describe("Netlify settings match the Node server's", () => {
  const toml = readFileSync("netlify.toml", "utf8");
  it.each(Object.entries(SECURITY_HEADERS))("sends the same %s", (name, value) => expect(toml).toContain(`${name} = "${value}"`));
  it("uses the same rate limit", () => {
    const fn = readFileSync("netlify/functions/keyword-research-proxy.mts", "utf8");
    expect(fn).toMatch(new RegExp(`windowLimit: ${LIMIT}\\b`));
    expect(fn).toMatch(new RegExp(`windowSize: ${WINDOW_MS / 1000}\\b`));
  });
});
