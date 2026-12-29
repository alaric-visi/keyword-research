import { describe, expect, it } from "vitest";
import { buildBrief, toMarkdown } from "../../src/core/brief";
import { axisTicks, lineUp, shareOfPeak } from "../../src/core/compare";
import { guessIntent } from "../../src/core/intent";
import { buildPlan, keywordPriority, planFigures } from "../../src/core/plan";
import { DEFAULT_WEIGHTS, explainPriority, priority, readWeights } from "../../src/core/priority";
import { groupQuestions } from "../../src/core/question-groups";
import { newRow, readRow, type Row } from "../../src/core/research-list";
import { buildTopics, groupVariants } from "../../src/core/topics";
import { stem, subjectOf } from "../../src/core/words";

const row = (keyword: string, volume: number | null = null, cpc: number | null = null, more: Partial<Row> = {}): Row => ({ ...newRow(keyword, "us"), volume, cpc, ...more });
const names = (rows: Row[]) => rows.map((r) => r.keyword);
const variants = (rows: Row[]) => groupVariants(rows).map((g) => names([g.main, ...g.others]));

describe("near-duplicates", () => {
  it("counts the plan's own example once, not three times", () => {
    const rows = [row("static site generator", 480, 7.83), row("static site generation", 480, 7.83), row("static website generator", 480, 7.83)];
    const [topic, ...rest] = buildTopics(rows);
    expect(rest).toEqual([]);
    expect(topic).toMatchObject({ demand: 480, main: { keyword: "static site generator" } });
  });
  it("joins plurals and other word orders without needing figures", () =>
    expect(variants([row("solar panel cost"), row("cost of solar panels")])).toHaveLength(1));
  it("keeps the order when it changes the meaning", () => expect(variants([row("pdf to word"), row("word to pdf")])).toHaveLength(2));
  it("keeps different searches with the same figures apart", () => expect(variants([row("dog food", 480, 7.83), row("cat litter", 480, 7.83)])).toHaveLength(2));
  it("keeps countries apart", () => expect(variants([row("crm", 10, 1), { ...row("crm", 10, 1), id: "gb:crm", country: "gb" }])).toHaveLength(2));
  it("doesn't treat unknown or zero figures as matching", () => expect(variants([row("red shoes", 0, 0), row("red shoes sale", 0, 0)])).toHaveLength(2));
});

describe("topics", () => {
  it("groups by the less common words, led by the busiest keyword", () => {
    const topics = buildTopics(["solar panel cost", "solar panel cost calculator", "solar panel installers", "solar panel installation", "solar panel grants"].map((k, i) => row(k, 1000 - i, 2)));
    expect(topics.map((t) => names(t.keywords))).toEqual([["solar panel cost", "solar panel cost calculator"], ["solar panel installers", "solar panel installation"], ["solar panel grants"]]);
    expect(topics[0]).toMatchObject({ demand: 1999, cpc: 2 });
  });
  it("shows demand as unknown, not zero, when nothing has been looked up", () => expect(buildTopics([row("new thing")])[0]).toMatchObject({ demand: null, cpc: null }));
  it("handles an empty list and keywords with no letters", () => {
    expect(buildTopics([])).toEqual([]);
    expect(buildTopics([row("???"), row("太阳能 电池"), row("the")])).toHaveLength(3);
  });
  it("matches related forms of a word", () => {
    expect(stem("generation")).toBe(stem("generator"));
    expect(stem("installers")).toBe(stem("installation"));
    expect(stem("news")).toBe("news");
  });
  it("finds the subject of a question", () => {
    expect(subjectOf("how do solar panels work")).toBe("solar panels work");
    expect(subjectOf("best crm 2026")).toBe("crm");
    expect(subjectOf("near me")).toBe("near me");
  });
});

describe("intent", () => {
  it.each([
    ["buy solar panels", "transactional"], ["plumber near me", "transactional"], ["best crm", "commercial"], ["hubspot vs salesforce", "commercial"], ["crm pricing", "commercial"],
    ["how to clean solar panels", "informational"], ["xero login", "navigational"], ["which laptop to buy", "commercial"], ["where to buy yeast", "transactional"], ["how much do solar panels cost", "informational"],
  ])("%s is %s", (keyword, intent) => expect(guessIntent(keyword)?.intent).toBe(intent));
  it("doesn't guess without a clue, or from part of a word", () => {
    expect(guessIntent("solar panels")).toBeNull();
    expect(guessIntent("bookcase")).toBeNull();
  });
  it("uses the visitor's choice first", () => {
    const chosen = row("buy shoes", 100, 1, { intent: "navigational" });
    expect(buildPlan(buildTopics([chosen]), DEFAULT_WEIGHTS)[0].intent).toBe("navigational");
  });
});

describe("priority", () => {
  const full = { volume: 1000, cpc: 5, intent: "commercial", trend: 0.1, difficulty: null, position: null } as const;
  it("is the weighted average of the points", () => {
    const result = priority(full, DEFAULT_WEIGHTS);
    expect(result.points).toEqual({ volume: 60, cpc: 50, intent: 75, trend: 60, difficulty: null, position: null });
    expect(result.score).toBeCloseTo(60 * 0.4 + 50 * 0.2 + 75 * 0.25 + 60 * 0.15);
    expect(explainPriority(result, DEFAULT_WEIGHTS)).toBe("Volume 60 × 40% + CPC 50 × 20% + Intent 75 × 25% + Trend 60 × 15% = 62. No data for difficulty, so the other weights share its part.");
  });
  it("ignores Google positions until they are given a weight, then rewards pages just short of the top", () => {
    expect(priority({ ...full, position: 5 }, DEFAULT_WEIGHTS).score).toBe(priority(full, DEFAULT_WEIGHTS).score);
    const points = (position: number) => priority({ ...full, position }, DEFAULT_WEIGHTS).points.position;
    expect([1, 3.9, 4, 10, 10.1, 20, 35, 80].map(points)).toEqual([20, 20, 100, 100, 75, 75, 40, 20]);
    expect(explainPriority(priority(full, { ...DEFAULT_WEIGHTS, position: 50 }), { ...DEFAULT_WEIGHTS, position: 50 })).toContain("No data for difficulty or Google position");
  });
  it("leaves missing parts out, and says so", () => {
    const result = priority({ ...full, cpc: null, trend: null }, DEFAULT_WEIGHTS);
    expect(result.score).toBeCloseTo((60 * 40 + 75 * 25) / 65);
    expect(result.missing).toEqual(["cpc", "trend", "difficulty"]);
    expect(explainPriority(result, DEFAULT_WEIGHTS)).toContain("No data for CPC, trend or difficulty");
  });
  it("gives no score without a volume or any weight", () => {
    expect(priority({ ...full, volume: null }, DEFAULT_WEIGHTS).score).toBeNull();
    expect(priority(full, { volume: 0, cpc: 0, intent: 0, trend: 0, difficulty: 0, position: 0 }).score).toBeNull();
    expect(priority({ ...full, volume: 0 }, DEFAULT_WEIGHTS).points.volume).toBe(0);
  });
  it("scores a trend against Wikipedia as a whole", () => {
    const points = (change: number, overall: number | null) => keywordPriority(row("x", 10), { change, overall, article: "X", lang: "en" }, null, DEFAULT_WEIGHTS).points.trend;
    expect(points(-0.2, -0.2)).toBeCloseTo(50);
    expect(points(-0.2, null)).toBeCloseTo(30);
    expect(points(0.2, -0.2)).toBeCloseTo(100);
  });
  it("repairs damaged weights", () => expect(readWeights({ volume: 10, cpc: "x", intent: -4 })).toEqual({ ...DEFAULT_WEIGHTS, volume: 10 }));
  it("puts the best topics first and unknown ones last", () => {
    const plan = buildPlan(buildTopics([row("unknown thing"), row("cheap boots", 100, 0.1), row("buy running shoes", 9000, 4), row("buy running shoe", 9000, 4)]), DEFAULT_WEIGHTS);
    expect(plan.map((t) => t.main.keyword)).toEqual(["buy running shoes", "cheap boots", "unknown thing"].map((k) => (k === "buy running shoes" ? "buy running shoe" : k)));
    expect(planFigures(plan)).toEqual({ demand: 9100, added: 18100 });
    expect(keywordPriority(row("x"), null, null, DEFAULT_WEIGHTS).score).toBeNull();
  });
});

describe("saved keywords", () => {
  const saved = { id: "us:crm", keyword: "crm", country: "us", volume: 10, cpc: 2, competition: null, overlap: null, source: "seed", parents: [], expanded: true };
  it("reads rows saved before projects existed", () => expect(readRow(saved)).toMatchObject({ volume: 10, tags: [], note: "", intent: null }));
  it("keeps unknown volumes, and drops bad extras", () => {
    expect(readRow({ ...saved, volume: null })?.volume).toBeNull();
    expect(readRow({ ...saved, intent: "nonsense", tags: ["a", 3], trend: { lang: "en", change: "x", article: "CRM" } })).toMatchObject({ intent: null, tags: ["a"], trend: { change: null, article: "CRM" } });
  });
  it("still refuses a volume that isn't a number", () => expect(readRow({ ...saved, volume: "10" })).toBeNull());
});

describe("questions, comparison and briefs", () => {
  it("groups questions by first word, without repeats or other searches", () =>
    expect(groupQuestions(["how solar works", "How solar works", "what's solar", "what is solar", "solar panels", "how"])).toEqual([
      { word: "How", questions: ["how solar works"] },
      { word: "What", questions: ["what's solar", "what is solar"] },
    ]));
  it("lines topics up by month, leaving gaps where there is no record", () => {
    const { months, views } = lineUp([[{ month: "2025-01", views: 5 }, { month: "2025-02", views: 10 }], [{ month: "2025-02", views: 7 }]]);
    expect(months).toEqual(["2025-01", "2025-02"]);
    expect(views).toEqual([[5, 10], [null, 7]]);
    expect(views.map(shareOfPeak)).toEqual([[50, 100], [null, 100]]);
  });
  it.each([[0, [0, 1]], [3, [0, 1, 2, 3]], [52_640, [0, 20_000, 40_000, 60_000]], [100, [0, 25, 50, 75, 100]]])("makes round ticks up to %d", (max, ticks) => expect(axisTicks(max)).toEqual(ticks));
  it("writes a brief that says what is missing, and escapes Markdown", () => {
    const [topic] = buildPlan(buildTopics([row("c# [guide] | tips", null, null, { note: "ask Sam" })]), DEFAULT_WEIGHTS);
    const text = toMarkdown(buildBrief({ topic, project: "Acme", country: "United States", date: "today", questions: null, season: null, notes: "", show: { count: String, money: String, percent: String } }));
    expect(text).toContain("# c\\# \\[guide\\] \\| tips");
    expect(text).toContain("- Total demand: Not known");
    expect(text).toContain("couldn't be loaded");
    expect(text).toContain("ask Sam");
  });
});
