import { describe, expect, it } from "vitest";
import { MAX_IMPORT, readImport, readNumber } from "../../src/core/import-keywords";
import { brandFromSite, brandTest, datesCompared, siteQueries, viewTests } from "../../src/core/site-opportunities";
import type { BingQueryRow } from "../../src/sources/bing";

const keywords = (text: string) => readImport(text).keywords.map((k) => k.keyword);

describe("importing", () => {
  it("reads pasted lines and commas, without repeats", () => {
    expect(keywords("solar panels\nheat pumps, Solar  Panels\r\n\nboilers")).toEqual(["solar panels", "heat pumps", "boilers"]);
    expect(readImport("a\nA").duplicates).toBe(1);
    expect(keywords("")).toEqual([]);
  });
  it("doesn't mistake a pasted keyword for a heading", () => expect(keywords("search\nseo")).toEqual(["search", "seo"]));
  it("reads a CSV by its headings", () => {
    const { keywords: [first, second], found } = readImport('Keyword,Volume,CPC (USD),Intent,Tags\n"shoes, red","1,300",$7.83,"Commercial, Informational","a; b"\nboots,,,,');
    expect(first).toMatchObject({ keyword: "shoes, red", volume: 1300, cpc: 7.83, intent: "commercial", tags: ["a", "b"] });
    expect(second).toMatchObject({ keyword: "boots", volume: null, cpc: null });
    expect(found).toEqual(["volume", "CPC"]);
  });
  it("reads files separated by semicolons, with decimal commas", () =>
    expect(readImport("keyword;volume;cpc\ncrm;1000;7,83\nerp;50;1,20").keywords[0]).toMatchObject({ keyword: "crm", volume: 1000, cpc: 7.83 }));
  it("skips title lines above the headings, as Google Keyword Planner writes them", () => {
    const { keywords: [first], notes } = readImport("Keyword Stats\n1 Dec - 31 Dec\nKeyword\tCurrency\tAvg. monthly searches\ncrm\tGBP\t1K – 10K\n");
    expect(first).toMatchObject({ keyword: "crm", volume: null });
    expect(notes.join()).toContain("ranges");
  });
  it("leaves out costs in another currency", () => {
    const { keywords: [first], notes } = readImport("keyword,currency,cpc\ncrm,GBP,4");
    expect(first.cpc).toBeNull();
    expect(notes.join()).toContain("GBP");
  });
  it("reads this app's own exports, and drops guessed intents", () => {
    const { keywords: [a, b] } = readImport("topic,keyword,country,volume,intent,intent_chosen_by\nx,crm,gb,5,commercial,rules\nx,'=crm,gb,5,commercial,you");
    expect(a).toMatchObject({ keyword: "crm", country: "gb", intent: null });
    expect(b).toMatchObject({ keyword: "=crm", intent: "commercial" });
    expect(keywords("site,search,impressions\nhttps://x.com,crm,5")).toEqual(["crm"]);
  });
  it("says when it couldn't tell which column holds the keywords", () => expect(readImport("a,b\nc,d").notes.join()).toContain("No keyword column"));
  it("stops at the limit, and says so", () => {
    const { keywords: all, notes } = readImport(Array.from({ length: MAX_IMPORT + 5 }, (_, i) => `k${i}`).join("\n"));
    expect(all).toHaveLength(MAX_IMPORT);
    expect(notes.join()).toContain("5 keywords were left out");
  });
  it("reads numbers but not ranges", () => expect(["1,300", "7,83 €", "1.200.000", "10K", "1-10", "", "0"].map(readNumber)).toEqual([1300, 7.83, 1_200_000, null, null, null, 0]));
});

const query = (q: string, week: number, impressions: number, clicks = 0, position = 5): BingQueryRow => ({
  query: q, date: week ? `2026-11-${String(week).padStart(2, "0")}` : "", impressions, clicks, avgImpressionPosition: position, avgClickPosition: 0,
});

describe("site searches", () => {
  const rows = [...[1, 2, 3, 4].flatMap((w) => [query("up", w, w > 2 ? 60 : 30), query("down", w, w > 2 ? 10 : 50), query("tiny", w, w)]), query("new", 4, 40), query("clicked", 1, 200, 60, 2), query("clicked", 4, 200, 60, 2)];
  const queries = siteQueries(rows);
  const tests = viewTests(queries);
  const shown = (view: keyof typeof tests) => queries.filter(tests[view]).map((q) => q.query);

  it("compares the latest dates with those before", () => {
    expect(datesCompared(rows)).toBe(2);
    expect(queries.find((q) => q.query === "up")?.change).toBe(1);
    expect(queries.find((q) => q.query === "new")?.change).toBeNull();
  });
  it("finds rising, falling and new searches, ignoring tiny ones", () => {
    expect(shown("rising")).toEqual(["up", "new"]);
    expect(shown("falling")).toEqual(["down"]);
  });
  it("finds positions 4 to 20, and page-one searches with few clicks", () => {
    expect(shown("reach")).not.toContain("clicked");
    expect(shown("clicks")).toEqual(["up", "down"]);
  });
  it("copes with one date, or none", () => {
    expect(datesCompared([query("a", 1, 5)])).toBe(0);
    expect(siteQueries([query("a", 0, 5)])[0]).toMatchObject({ change: null, recent: 0 });
  });
  it("guesses the brand from the address", () => {
    expect(["https://www.example.com/", "https://shop.acme-tools.com", "https://acme.co.uk/x", "http://localhost"].map(brandFromSite)).toEqual(["example", "acme tools", "acme", "localhost"]);
  });
  it("matches brand words whatever their spacing", () => {
    const isBrand = brandTest("acme tools, ACT");
    expect(["AcmeTools login", "acme-tools", "tools"].map(isBrand)).toEqual([true, true, false]);
    expect(brandTest(" , ")("anything")).toBe(false);
  });
});
