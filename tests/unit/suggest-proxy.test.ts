import { describe, expect, it, vi } from "vitest";
import { handleProxyRequest } from "../../server/proxy.ts";

const PREFIX = "/api/keyword-research";
const ask = (path: string, headers: Record<string, string> = {}) =>
  handleProxyRequest(new Request(`http://localhost${PREFIX}${path}`, { headers }), ["https://allowed.example"]);

function stubFetch(body: unknown, init?: ResponseInit) {
  const spy = vi.fn(async (_url: string | URL, _init?: RequestInit) => new Response(JSON.stringify(body), init));
  vi.stubGlobal("fetch", spy);
  return spy;
}

describe("autocomplete proxy", () => {
  it.each([
    ["gb", "en", "uk-en"],
    ["us", "en", "us-en"],
    ["jp", "ja", "jp-jp"],
    ["kr", "ko", "kr-kr"],
    ["hk", "zh", "hk-tzh"],
    ["tw", "zh", "tw-tzh"],
    ["no", "nb", "no-no"],
    ["sa", "ar", "xa-ar"],
    ["bo", "es", "xl-es"],
    ["ng", "en", "wt-wt"],
  ])("asks DuckDuckGo for the right region: %s", async (gl, hl, region) => {
    const spy = stubFetch(["council", ["council tax"]]);
    const res = await ask(`/suggest/duckduckgo?q=council&gl=${gl}&hl=${hl}`);
    expect(await res.json()).toEqual({ engine: "duckduckgo", query: "council", suggestions: ["council tax"] });
    expect(new URL(String(spy.mock.calls[0][0])).searchParams.get("kl")).toBe(region);
  });
});
