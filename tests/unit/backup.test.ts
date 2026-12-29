import { describe, expect, it } from "vitest";
import { readBackup, writeBackup, type ProjectBackup } from "../../src/core/backup";
import { DEFAULT_WEIGHTS } from "../../src/core/priority";
import { newRow } from "../../src/core/research-list";

const project = (more: Partial<ProjectBackup> = {}): ProjectBackup => ({ name: "Acme", notes: "", reportIntro: "", weights: DEFAULT_WEIGHTS, rows: [], bingRows: [], ...more });
const file = (projects: unknown, more: object = {}) => JSON.stringify({ app: "keyword-research", version: 1, projects, ...more });

describe("backups", () => {
  it("bring back everything that was saved", () => {
    const saved = project({
      notes: "Launch in March",
      reportIntro: "Hello",
      weights: { ...DEFAULT_WEIGHTS, cpc: 5 },
      rows: [{ ...newRow("café", "fr"), volume: 10, tags: ["a"], note: "n", intent: "commercial", noData: false, trend: { change: 0.1, overall: null, article: "Café", lang: "fr" }, difficulty: { score: 37, checkedAt: "2026-12-01T00:00:00.000Z" } }],
      bingRows: [{ id: "us:tea", keyword: "tea", country: "us", language: "en-US", weeks: [{ date: "2026-12-01", impressions: 1, broadImpressions: 2 }], fetchedAt: "2026-12-02" }],
    });
    expect(readBackup(writeBackup([saved], new Date()))).toEqual({ projects: [saved], skipped: 0 });
  });
  it.each([["not JSON", "keyword,volume"], ["another app's file", '{"projects":[]}'], ["nothing", ""]])("refuse %s", (_what, text) => expect(() => readBackup(text)).toThrow("isn't a backup"));
  it("refuse a newer version and an empty one", () => {
    expect(() => readBackup(file([project()], { version: 2 }))).toThrow("newer version");
    expect(() => readBackup(file([]))).toThrow("no projects");
  });
  it("leave out what can't be used, and count it", () => {
    const { projects, skipped } = readBackup(file([{ name: "x".repeat(200), weights: "no", rows: [newRow("tea", "us"), newRow("tea", "not a country"), { id: 7 }, null] }]));
    expect(projects[0]).toMatchObject({ weights: DEFAULT_WEIGHTS, notes: "", bingRows: [] });
    expect(projects[0].name).toHaveLength(60);
    expect(projects[0].rows.map((r) => r.keyword)).toEqual(["tea"]);
    expect(skipped).toBe(3);
  });
  it("don't trust ids or links", () => {
    const trend = { change: 0, overall: 0, article: "A", lang: "evil.example/#" };
    const { projects } = readBackup(file([{ name: "A", rows: [{ ...newRow("tea", "us"), id: "us:other", trend }, newRow("Tea", "us")] }]));
    expect(projects[0].rows.map((r) => [r.id, r.trend])).toEqual([["us:tea", undefined]]);
    expect(readBackup(file([{ name: "A", rows: [{ ...newRow("tea", "us"), trend }] }])).projects[0].rows[0].trend).toBeUndefined();
  });
});
