import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CancelledError, ConnectionError, request, retryAfterMs } from "../../src/core/http";

const reply = (status: number, headers = {}) => new Response("{}", { status, headers });
const stub = (...replies: (() => Promise<Response>)[]) => {
  const spy = vi.fn(() => replies[Math.min(spy.mock.calls.length, replies.length) - 1]());
  vi.stubGlobal("fetch", spy);
  return spy;
};
const ok = async () => reply(200);

describe("request", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits as long as the provider asks, then tries again", async () => {
    const spy = stub(async () => reply(429, { "Retry-After": "3" }), ok);
    const result = request("https://x.test", { service: "X", retries: 1 });
    await vi.advanceTimersByTimeAsync(2900);
    expect(spy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect((await result).status).toBe(200);
  });

  it("reports the failure straight away when the wait is too long", async () => {
    const spy = stub(async () => reply(429, { "Retry-After": "600" }));
    expect((await request("https://x.test", { service: "X", retries: 2 })).status).toBe(429);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("never repeats a call unless asked to", async () => {
    const spy = stub(async () => reply(503));
    expect((await request("https://x.test", { service: "X" })).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("doesn't retry a request the provider rejected", async () => {
    const spy = stub(async () => reply(400));
    await request("https://x.test", { service: "X", retries: 2 });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("names the service when it can't be reached", async () => {
    stub(async () => Promise.reject(new TypeError("Failed to fetch")));
    const err = await request("https://x.test", { service: "Wikipedia" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConnectionError);
    expect((err as Error).message).toContain("Couldn't reach Wikipedia");
  });

  it("stops waiting when cancelled", async () => {
    const spy = stub(async () => reply(503));
    const run = new AbortController();
    const result = request("https://x.test", { service: "X", retries: 3, signal: run.signal }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    run.abort();
    expect(await result).toBeInstanceOf(CancelledError);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

it("gives up on a provider that never answers", async () => {
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
    new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason as Error))));
  const err = await request("https://x.test", { service: "X", timeoutMs: 20 }).catch((e: unknown) => e);
  expect(err).toMatchObject({ timedOut: true });
});

describe("retryAfterMs", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  it.each([
    ["5", 5000],
    ["Thu, 01 Jan 2026 00:00:10 GMT", 10_000],
    ["Wed, 31 Dec 2025 00:00:00 GMT", 0],
    ["soon", null],
    [null, null],
  ])("reads %j", (header, ms) => expect(retryAfterMs(header, now)).toBe(ms));
});
