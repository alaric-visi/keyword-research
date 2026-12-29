import type { Page } from "@playwright/test";
import { expect, openTab, saveBingKey, startWith, test } from "./fixtures";

const row = (keyword: string, volume: number, more: object = {}) => ({ id: `us:${keyword}`, keyword, country: "us", volume, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true, tags: [], note: "", intent: null, ...more });
const WORDS = ["tea", "bicycle", "guitar", "piano", "ladder", "kettle", "anvil", "carpet", "violin", "hammer", "candle", "mirror"];
const page = (app: Page) => app.locator("#reportPage");

async function open(app: Page): Promise<void> {
  await openTab(app, "Plan");
  await app.locator("#planReport").click();
}

test("lists the top topics without private notes, and keeps the introduction", async ({ app }) => {
  await startWith(app, { "kx.rows": WORDS.map((w, i) => row(w, 1000 - i, { note: "pays late", tags: ["private"] })) });
  await open(app);
  await expect(page(app).locator("h3")).toHaveText("My keywords");
  await expect(page(app).locator("tbody tr")).toHaveCount(10);
  await expect(page(app)).not.toContainText(/pays late|private/);
  await expect(app.locator("#reportSite")).toBeVisible();
  await app.locator("#reportTopics").selectOption("All of them");
  await expect(page(app).locator("tbody tr")).toHaveCount(12);
  await app.locator("#reportIntro").fill("Hello <b>Sam</b>.");
  await expect(page(app)).toContainText("Hello <b>Sam</b>.");
  await app.locator("#reportPanelClose").click();
  await app.reload();
  await open(app);
  await expect(page(app)).toContainText("Hello <b>Sam</b>.");
});

test("adds opportunities and changes from My site, for that project only", async ({ app }) => {
  await startWith(app, { "kx.rows": [row("tea", 100)] });
  const line = (Query: string, week: number, Impressions: number, AvgImpressionPosition: number) => ({ Query, Date: `/Date(${Date.UTC(2026, 10, 1 + week * 7)})/`, Impressions, Clicks: 1, AvgImpressionPosition });
  await app.route("**/bing/GetQueryStats*", (r) => r.fulfill({ json: { d: [0, 1].flatMap((w) => [line("widgets", w, w ? 90 : 30, 8), line("gadgets", w, w ? 20 : 80, 30)]) } }));
  await saveBingKey(app);
  await openTab(app, "My site");
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  await expect(app.locator("#status")).toHaveText("2 searches found.");
  await open(app);
  await expect(app.locator("#reportSite")).toBeHidden();
  await expect(page(app)).toContainText("example.com had 4 clicks from Bing and was shown 220 times, Nov 1, 2026 to Nov 8, 2026");
  await expect(page(app)).toContainText("comparing the latest date with the one before.");
  await expect(page(app).locator("tr", { hasText: "widgets" })).toHaveText(["widgets12028.0", "widgets120+200%"]);
  await expect(page(app).locator("tr", { hasText: "gadgets" })).toHaveText(["gadgets100-75%"]);
  await app.locator("#reportPanelClose").click();
  await app.locator("#projectPill").click();
  await app.locator("#projectNew").fill("Another client");
  await app.locator("#projectNew").press("Enter");
  await app.locator("#planEmpty [data-import]").click();
  await app.locator("#importText").fill("coffee");
  await app.locator("#importAdd").click();
  await app.locator("#planReport").click();
  await expect(page(app)).not.toContainText("widgets");
});

test("prints only the report, over as many pages as it needs", async ({ app }) => {
  // Two-letter endings keep each made-up word in a topic of its own.
  const words = Array.from({ length: 120 }, (_, i) => `${WORDS[i % 12]}${String.fromCharCode(97 + Math.floor(i / 12))}q`);
  await startWith(app, { "kx.rows": words.map((w, i) => row(w, 1000 - i)) });
  await open(app);
  await app.locator("#reportTopics").selectOption("All of them");
  await app.evaluate(() => {
    window.print = () => {
      document.documentElement.dataset.title = document.title;
      dispatchEvent(new Event("afterprint"));
    };
  });
  await app.locator("#reportPrint").click();
  await expect(app.locator("html")).toHaveAttribute("data-title", "My keywords keyword report");
  await expect(app).toHaveTitle(/^Keyword Research/);
  await app.emulateMedia({ media: "print" });
  await expect(page(app)).toBeVisible();
  for (const id of ["#reportIntro", "#reportPrint", ".app-header", "main"]) await expect(app.locator(id)).toBeHidden();
  const pdf = (await app.pdf({ format: "A4" })).toString("latin1");
  const pages = pdf.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  expect(pages).toBeGreaterThan(2);
  expect(pages).toBeLessThan(8);
});

test("fits a phone", async ({ app }) => {
  await startWith(app, { "kx.rows": WORDS.map((w, i) => row(w, 1000 - i, { difficulty: { score: 40, checkedAt: "2026-12-01" } })) });
  await app.setViewportSize({ width: 375, height: 800 });
  await open(app);
  expect(await app.locator("#reportPanel").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await app.locator("#reportPanelClose").click();
  expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
