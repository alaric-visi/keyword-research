import { describe, expect, it, vi } from "vitest";
import { handleProxyRequest } from "../../server/proxy.ts";
import { COUNTRIES } from "../../src/core/countries";
import { DEFAULT_WEIGHTS, priority } from "../../src/core/priority";
import { readRow } from "../../src/core/research-list";
import { getDifficulty, priceOf } from "../../src/sources/dataforseo";

const LOGIN = btoa("me@example.com:secret-password");
const own = { "Sec-Fetch-Site": "same-origin", Origin: "https://this.example", "Content-Type": "application/json", "X-DataForSEO-Login": LOGIN };
const ask = (body: unknown = { country: "gb", keywords: ["tea"] }, headers: Record<string, string> = own, name = "check") =>
  handleProxyRequest(new Request(`http://localhost/api/keyword-research/difficulty/${name}`, { method: "POST", headers, body: JSON.stringify(body) }), []);
/** Stands in for DataForSEO. */
const provider = (body: unknown, status = 200) => {
  const spy = vi.fn(async (_url: string | URL, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", spy);
  return spy;
};
const reply = (items: unknown, code = 20000) => ({ status_code: 20000, cost: 0.0121, tasks: [{ status_code: code, result: [{ items }] }] });

describe("the difficulty service", () => {
  it("asks DataForSEO once, for the right place, with the visitor's own login", async () => {
    const spy = provider(reply([{ keyword: "tea", keyword_difficulty: 37 }]));
    const res = await ask();
    expect(await res.json()).toEqual({ found: [["tea", 37]], cost: 0.0121 });
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://api.dataforseo.com/v3/dataforseo_labs/google/bulk_keyword_difficulty/live");
    expect(init?.headers).toMatchObject({ Authorization: `Basic ${LOGIN}` });
    expect(JSON.parse(String(init?.body))).toEqual([{ keywords: ["tea"], location_code: 2826, language_code: "en" }]);
  });
  it("knows every country the app offers", async () => {
    provider(reply([]));
    for (const { code } of COUNTRIES) expect((await ask({ country: code, keywords: ["tea"] })).status, code).toBe(200);
  });
  it.each([
    ["a country it doesn't know", { country: "constructor", keywords: ["tea"] }], ["no keywords", { country: "gb", keywords: [] }], ["too many", { country: "gb", keywords: Array(1001).fill("tea") }],
    ["one that's too long", { country: "gb", keywords: ["x".repeat(101)] }], ["something else", { country: "gb", keywords: [{}] }], ["nothing", null],
  ])("refuses %s before anything is charged", async (_what, body) => {
    const spy = provider(reply([]));
    expect((await ask(body)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });
  it.each([
    ["another website", { ...own, "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example" }, 403], ["a page that hides where it's from", { ...own, "Sec-Fetch-Site": "cross-site", Origin: "null" }, 403],
    ["another site on the same domain", { ...own, "Sec-Fetch-Site": "same-site" }, 403], ["no login", { ...own, "X-DataForSEO-Login": "" }, 401], ["a login that would add headers", { ...own, "X-DataForSEO-Login": "abc def" }, 401],
  ])("turns away %s", async (_who, headers, status) => {
    const spy = provider(reply([]));
    expect((await ask(undefined, headers)).status).toBe(status);
    expect(spy).not.toHaveBeenCalled();
  });
  it("only takes POST, and other services still don't", async () => {
    const send = (path: string, method: string) => handleProxyRequest(new Request(`http://localhost/api/keyword-research/${path}`, { method, headers: { "Sec-Fetch-Site": "same-origin" } }), []);
    expect((await send("difficulty/check", "GET")).status).toBe(405);
    expect((await send("bing/GetUserSites", "POST")).status).toBe(405);
    expect((await ask(undefined, own, "other")).status).toBe(404);
  });
  it.each([
    [{ status_code: 40100 }, 401, "login"], [{ status_code: 40100 }, 200, "login"], [{ status_code: 40200 }, 402, "funds"], [reply(null, 40210), 200, "funds"], [reply(null, 40203), 200, "daily-limit"],
    [reply(null, 40207), 200, "address"], [reply(null, 40202), 200, "limit"], [reply(null, 40501), 200, "bad-request"], [reply(null, 50000), 200, "unreachable"], [{}, 500, "unreachable"], ["odd", 200, "unreachable"], ["odd", 401, "login"],
  ])("explains %j with status %d as %s", async (body, status, error) => {
    provider(body, status);
    const res = await ask();
    expect(res.ok).toBe(false);
    expect(await res.json()).toEqual({ error });
  });
  it("never repeats the login or tries again when DataForSEO can't be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.fn(async () => Promise.reject(new Error(LOGIN)));
    vi.stubGlobal("fetch", spy);
    const res = await ask();
    expect(res.status).toBe(502);
    expect((await res.text()) + JSON.stringify(log.mock.calls)).not.toContain(LOGIN);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("difficulty figures", () => {
  it("are matched whatever the capitals, and odd ones are left out", async () => {
    const spy = provider({ found: [["Tea", 0], ["milk", null], ["jam", 130], ["bun", "7"], null], cost: "free" });
    const { scores, cost } = await getDifficulty(["Tea"], "gb", "mé:p:w");
    expect([...scores]).toEqual([["tea", 0]]);
    expect(cost).toBeNull();
    const login = (spy.mock.calls[0][1]?.headers as Record<string, string>)["X-DataForSEO-Login"];
    expect(Buffer.from(login, "base64").toString()).toBe("mé:p:w");
  });
  it("cost what DataForSEO says for 1,000 keywords", () => expect(priceOf(1000, 1)).toBeCloseTo(0.132));
  it("lower the score as they rise, once they are known", () => {
    const score = (difficulty: number | null) => priority({ volume: 1000, cpc: null, intent: null, trend: null, difficulty, position: null }, DEFAULT_WEIGHTS).score;
    expect([null, 0, 40, 100].map(score).map((s) => Math.round(s!))).toEqual([60, 73, 60, 40]);
  });
  it("are read back safely", () => {
    const saved = { id: "us:tea", keyword: "tea", country: "us", volume: 1 };
    expect(readRow({ ...saved, difficulty: { score: 0, checkedAt: "2026-12-01" } })?.difficulty).toEqual({ score: 0, checkedAt: "2026-12-01" });
    expect(readRow({ ...saved, difficulty: { score: 900, checkedAt: "2026-12-01" } })?.difficulty?.score).toBeNull();
    expect(readRow({ ...saved, difficulty: { score: 5 } })?.difficulty).toBeUndefined();
  });
});
