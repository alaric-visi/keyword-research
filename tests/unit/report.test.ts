import { describe, expect, it } from "vitest";
import { toMarkdown } from "../../src/core/brief";
import { buildPlan, planFigures } from "../../src/core/plan";
import { DEFAULT_WEIGHTS } from "../../src/core/priority";
import { buildReport, type ReportParts } from "../../src/core/report";
import { newRow, type Row } from "../../src/core/research-list";
import type { SiteQuery } from "../../src/core/site-opportunities";
import { buildTopics } from "../../src/core/topics";

const row = (keyword: string, volume: number | null, more: Partial<Row> = {}): Row => ({ ...newRow(keyword, "us"), volume, ...more });
const search = (query: string, impressions: number, clicks: number, position: number, change: number | null): SiteQuery => ({ query, impressions, clicks, position, ctr: clicks / impressions, change, recent: 2 * impressions });

function report(rows: Row[], more: Partial<ReportParts> = {}): string {
  const topics = buildPlan(buildTopics(rows), DEFAULT_WEIGHTS);
  return toMarkdown(buildReport({
    project: "Acme", date: "today", intro: "", topics, limit: 10, figures: planFigures(topics), weights: DEFAULT_WEIGHTS, countryOf: null, site: null,
    show: { count: String, money: (n) => `$${n}`, percent: (n) => `${Math.round(n * 100)}%` }, ...more,
  }));
}
const site: ReportParts["site"] = {
  engine: "Google", site: "acme.example", dates: "Nov 1 to Nov 28", totals: { clicks: 50, impressions: 900, position: 6 }, comparison: { latest: "the 28 days shown", earlier: "the 28 before" },
  searches: [search("near miss", 400, 4, 8, 0.5), search("top spot", 300, 40, 1, 0), search("sliding", 100, 0, 30, -0.5), search("fresh", 60, 1, 40, null)],
};

describe("the client report", () => {
  it("never includes notes or tags", () => {
    const text = report([row("tea", 100, { note: "client pays late", tags: ["secret-tag"] })]);
    expect(text).toContain("tea");
    expect(text).not.toMatch(/pays late|secret/);
  });
  it("leaves out columns and explanations that have no figures", () => {
    const text = report([row("tea", 100)]);
    expect(text).toContain("|  | Topic | Searches a month | Priority |");
    expect(text).not.toMatch(/Difficulty|Trend|DataForSEO|Opportunities|Recent changes/);
    const full = report([row("tea", 100, { difficulty: { score: 0, checkedAt: "2026-12-01" } })]);
    expect(full).toContain("| Difficulty |");
    expect(full).toContain("| 0 |");
    expect(full).toContain("DataForSEO's estimate");
  });
  it("lists only as many topics as asked, and says so", () => {
    const text = report([row("tea", 300), row("bicycle", 200), row("guitar", 100)], { limit: 2 });
    expect(text).toContain("The top 2 of 3 topics");
    expect(text).not.toContain("guitar");
  });
  it("shows opportunities and changes from the site's own searches", () => {
    const text = report([row("tea", 100)], { site });
    expect(text).toContain("acme.example had 50 clicks from Google and was shown 900 times, Nov 1 to Nov 28");
    const [, chances, moves] = /## Opportunities([\s\S]*)## Recent changes([\s\S]*)## About/.exec(text)!;
    expect(chances).toContain("| near miss | 400 | 4 | 8.0 |");
    expect(chances).not.toContain("sliding");
    expect(moves).toMatch(/more often:[\s\S]*near miss \| 400 \| 50%[\s\S]*fresh \| 60 \| New[\s\S]*less often:[\s\S]*sliding \| 100 \| -50%/);
    expect(moves).not.toContain("top spot");
  });
  it("says when there is nothing to compare with", () => expect(report([row("tea", 1)], { site: { ...site, comparison: null } })).toContain("doesn't have enough earlier figures"));
  it("keeps the introduction's paragraphs, and copes with an unknown volume", () => {
    const text = report([row("tea", null)], { intro: "Hello.\n\nSecond part.\n" });
    expect(text).toContain("today\n\nHello.\n\nSecond part.\n\n## At a glance\n\n- 1 topic, from 1 keyword\n");
    expect(text).toContain("| 1 | tea | — |");
  });
});
