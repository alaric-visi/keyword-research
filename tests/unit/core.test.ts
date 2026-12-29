import { describe, expect, it } from "vitest";
import { parseBingDate } from "../../src/sources/bing";
import { parseKeywords, selectedInOrder, skippedNote } from "../../src/core/keywords";
import { readBingRow, readRow } from "../../src/core/research-list";
import { seasonality, trendFigures } from "../../src/core/trend-figures";
import { impressionsByDate, siteFigures, totalByQuery } from "../../src/core/site-queries";
import { rampColour } from "../../src/ui/ramp";

describe("parseKeywords", () => {
  it("splits on commas and new lines, tidies spaces and drops repeats", () => {
    expect(parseKeywords(" static  site,SEO\r\nseo\n\n, café ")).toEqual(["static site", "SEO", "café"]);
  });
});

describe("skippedNote", () => {
  it("is empty when every keyword is used", () => expect(skippedNote(["a"], 1)).toBe(""));
  it("names what was left out", () => expect(skippedNote(["a", "b", "c"], 1)).toContain("“b”, “c” weren't"));
});

describe("selectedInOrder", () => {
  it("follows the on-screen order, then adds ticked items the filter hides (B11)", () => {
    expect(selectedInOrder(["c", "a"], ["a", "b", "c", "d"], (x) => x !== "d")).toEqual(["c", "a", "b"]);
  });
});

describe("parseBingDate", () => {
  it.each([
    ["/Date(1764547200000)/", "2025-12-01"],
    ["/Date(1764547200000-0800)/", "2025-12-01"],
    ["2025-12-01T00:00:00Z", "2025-12-01"],
    ["nonsense", ""],
    [null, ""],
  ])("reads %j", (raw, day) => expect(parseBingDate(raw)).toBe(day));
});

describe("totalByQuery", () => {
  const row = (query: string, impressions: number, clicks: number, position: number) => ({
    query, date: "2025-12-01", impressions, clicks, avgImpressionPosition: position, avgClickPosition: 0,
  });
  it("adds up periods and weights position by impressions", () => {
    expect(totalByQuery([row("Widgets", 100, 5, 10), row("widgets", 300, 15, 2)])).toEqual([
      { query: "Widgets", impressions: 400, clicks: 20, ctr: 0.05, position: 4 },
    ]);
  });
  it("copes with a search that had no impressions", () => {
    expect(totalByQuery([row("w", 0, 0, 0)])[0]).toMatchObject({ ctr: 0, position: 0 });
  });
});

describe("trendFigures", () => {
  const months = (views: number[]) => views.map((v, i) => ({ month: `m${i}`, views: v }));
  it("compares the last 12 months with the 12 before", () => {
    const f = trendFigures(months([...Array<number>(12).fill(100), ...Array<number>(11).fill(150), 210]));
    expect(f.average).toBe(155);
    expect(f.change).toBeCloseTo(0.55);
    expect(f.peak).toEqual({ month: "m23", views: 210 });
  });
  it("gives no comparison without two full years", () => expect(trendFigures(months([1, 2, 3])).change).toBeNull());
});

describe("saved rows", () => {
  const row = { id: "us:a", keyword: "a", country: "us", volume: 1, cpc: 0, competition: null, overlap: null, source: "seed", parents: [], expanded: true };
  it("keeps a row saved before data dates existed", () => expect(readRow(row)).toMatchObject({ keyword: "a", cachedAt: undefined }));
  it("keeps a missing CPC as unknown", () => expect(readRow({ ...row, cpc: null })).toMatchObject({ cpc: null }));
  it.each([null, "x", [], { ...row, volume: "1" }, { ...row, keyword: "" }])("rejects %j", (v) => expect(readRow(v)).toBeNull());
  it("drops only the damaged weeks of a Bing row", () => {
    const week = { date: "2025-12-01", impressions: 1, broadImpressions: 2 };
    expect(readBingRow({ id: "us:a", keyword: "a", country: "us", weeks: [week, { date: "?" }] })?.weeks).toEqual([week]);
  });
});

describe("seasonality", () => {
  const year = (y: number, views: (m: number) => number) => Array.from({ length: 12 }, (_, m) => ({ month: `${y}-${String(m + 1).padStart(2, "0")}`, views: views(m) }));
  it("averages each month across the years, against a typical month", () => {
    const season = seasonality([...year(2024, (m) => (m === 3 ? 230 : 100)), ...year(2025, (m) => (m === 3 ? 210 : 100))])!;
    expect(season[3].average).toBe(220);
    expect(season[3].change).toBeCloseTo(1);
    expect(season[0].change).toBeCloseTo(-1 / 11);
  });
  it("needs every month of the year, and some views", () => {
    expect(seasonality(year(2025, () => 5).slice(1))).toBeNull();
    expect(seasonality(year(2025, () => 0))).toBeNull();
    expect(seasonality([])).toBeNull();
  });
});

describe("site figures", () => {
  const row = (query: string, date: string, impressions: number, clicks: number, avgImpressionPosition: number) => ({ query, date, impressions, clicks, avgImpressionPosition, avgClickPosition: 0 });
  const rows = [row("b", "2026-11-08", 30, 3, 2), row("a", "2026-11-01", 10, 1, 6), row("a", "2026-11-08", 10, 0, 6), row("a", "", 50, 0, 6)];
  it("weights position by impressions", () => {
    expect(siteFigures(totalByQuery(rows.slice(0, 3)))).toEqual({ impressions: 50, clicks: 4, ctr: 0.08, position: 3.6 });
    expect(siteFigures([])).toEqual({ impressions: 0, clicks: 0, ctr: 0, position: 0 });
  });
  it("adds impressions up by date, in order, skipping rows without one", () =>
    expect(impressionsByDate(rows)).toEqual([{ date: "2026-11-01", impressions: 10 }, { date: "2026-11-08", impressions: 40 }]));
});

describe("rampColour", () => {
  it("gets steadily stronger", () => {
    const darkness = Array.from({ length: 21 }, (_, i) => {
      const [r, g, b] = rampColour(i / 20).match(/\d+/g)!.map((c) => (Number(c) / 255) ** 2.2);
      return -(0.2126 * r + 0.7152 * g + 0.0722 * b);
    });
    expect(darkness).toEqual([...darkness].sort((a, b) => a - b));
  });
  it("stays within the scale", () => expect([rampColour(-1), rampColour(2)]).toEqual([rampColour(0), rampColour(1)]));
});
