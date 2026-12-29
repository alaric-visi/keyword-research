import { describe, expect, it } from "vitest";
import { competingPages } from "../../src/core/competing-pages";
import { brandFromSite, compareTotals, viewTests } from "../../src/core/site-opportunities";
import { addDays, datesToAsk, impressionsOverTime, pacificToday, periodFrom, type DateFigures } from "../../src/core/site-period";
import { siteFigures } from "../../src/core/site-queries";

const TODAY = "2026-12-23";
const dates = (from: string, count: number, impressions = 10): DateFigures[] => Array.from({ length: count }, (_, i) => ({ date: addDays(from, i), clicks: 1, impressions, position: 5 }));

describe("which dates to compare", () => {
  it("uses US Pacific dates, as Google does", () => {
    expect(pacificToday(new Date("2026-12-23T07:59:00Z"))).toBe("2026-12-22");
    expect(pacificToday(new Date("2026-12-23T08:01:00Z"))).toBe("2026-12-23");
  });
  it("ends on the latest date with figures", () => {
    const { now, before } = periodFrom(dates("2026-10-20", 63), 28, TODAY);
    expect(now).toEqual({ from: "2026-11-24", to: "2026-12-21" });
    expect(before).toEqual({ from: "2026-10-27", to: "2026-11-23" });
  });
  it("allows for the usual delay when a quiet site has nothing recent", () => {
    expect(periodFrom(dates("2026-11-01", 5), 28, TODAY).now.to).toBe("2026-12-20");
    expect(periodFrom([], 28, TODAY)).toEqual({ now: { from: "2026-11-23", to: "2026-12-20" }, before: null });
  });
  it("doesn't compare with a time before the site was added, or before Google's history", () => {
    expect(periodFrom(dates("2026-11-20", 32), 28, TODAY).before).toBeNull();
    const asked = datesToAsk(365, TODAY);
    expect(asked.from).toBe(addDays(TODAY, -480));
    expect(periodFrom(dates(asked.from, 478), 365, TODAY).before).toBeNull();
  });
});

describe("figures by date", () => {
  it("weights position by impressions, and copes with nothing", () => {
    expect(siteFigures([{ clicks: 1, impressions: 30, position: 2 }, { clicks: 2, impressions: 10, position: 10 }])).toEqual({ clicks: 3, impressions: 40, ctr: 0.075, position: 4 });
    expect(siteFigures([])).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0 });
  });
  it("fills in days Google leaves out", () => {
    const { points, period } = impressionsOverTime([{ date: "2026-12-02", clicks: 0, impressions: 7, position: 1 }], { from: "2026-12-01", to: "2026-12-03" });
    expect(period).toBe("day");
    expect(points.map((p) => p.impressions)).toEqual([0, 7, 0]);
  });
  it("adds long periods up into whole weeks, ending on the last day", () => {
    const { points, period } = impressionsOverTime(dates("2026-01-01", 365), { from: "2026-01-01", to: "2026-12-31" });
    expect([period, points.length]).toEqual(["week", 52]);
    expect(points.every((p) => p.impressions === 70)).toBe(true);
    expect(points.at(-1)?.date).toBe("2026-12-25");
  });
});

describe("comparing two periods", () => {
  const search = (query: string, impressions: number) => ({ query, impressions, clicks: 0, ctr: 0, position: 5 });
  const compare = (complete: boolean) => compareTotals({ rows: [search("up", 60), search("new", 50)], more: false }, { rows: [search("up", 30)], more: !complete }, (q) => q.query);
  it("finds changes and new searches", () => {
    expect(compare(true).map((q) => q.change)).toEqual([1, null]);
    expect(compare(true).filter(viewTests(compare(true)).rising).map((q) => q.query)).toEqual(["up", "new"]);
  });
  it("doesn't call a search new when the earlier list was cut short", () => {
    expect(compare(false).filter(viewTests(compare(false)).rising).map((q) => q.query)).toEqual(["up"]);
  });
});

describe("searches that have gone", () => {
  const search = (query: string, impressions: number) => ({ query, impressions, clicks: 1, ctr: 0.1, position: 5 });
  const compare = (more: boolean) => compareTotals({ rows: [search("kept", 40)], more }, { rows: [search("kept", 40), search("gone", 900), search("rare", 3)], more: false }, (q) => q.query);
  it("shows them as falling, unless they may only be further down", () => {
    expect(compare(false).filter(viewTests(compare(false)).falling)).toEqual([{ query: "gone", impressions: 0, clicks: 0, ctr: 0, position: 0, change: -1, recent: 900 }]);
    expect(compare(true).map((q) => q.query)).toEqual(["kept"]);
  });
});

describe("competing pages", () => {
  const row = (query: string, page: string, impressions: number, position = 5, clicks = 1) => ({ query, page: `https://a.example/${page}`, impressions, position, clicks });
  it("needs two pages with a real share", () => {
    const found = competingPages([row("both", "a", 60), row("both", "b", 40), row("both", "c", 5), row("one", "a", 95), row("one", "b", 5), row("rare", "a", 5), row("rare", "b", 5)]);
    expect(found.map((s) => s.query)).toEqual(["both"]);
    expect(found[0]).toMatchObject({ impressions: 105, clicks: 3 });
    expect(found[0].pages.map((p) => [p.page, Math.round(p.share * 100)])).toEqual([["https://a.example/a", 57], ["https://a.example/b", 38]]);
  });
  it("treats links to parts of a page as the page itself", () => {
    expect(competingPages([row("x", "guide", 50), row("x", "guide#prices", 50)])).toEqual([]);
    expect(competingPages([row("x", "guide", 30, 4), row("x", "guide#prices", 10, 8), row("x", "b", 40)])[0].pages.find((p) => p.page.endsWith("guide"))).toMatchObject({ impressions: 40, position: 5 });
  });
});

it("guesses the brand from a whole-domain property", () => {
  expect(["sc-domain:acme-tools.co.uk", "sc-domain:shop.example.com"].map(brandFromSite)).toEqual(["acme tools", "example"]);
});
