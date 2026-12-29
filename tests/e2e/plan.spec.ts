import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openTab, saveBingKey, search, test } from "./fixtures";

const LIST = "keyword,volume,cpc,tags\nstatic site generator,480,7.83,web\nstatic site generation,480,7.83,\nstatic website generator,480,7.83,\nbuy trainers,9000,3,shop\nmystery,,,";

async function openPlan(app: Page): Promise<void> {
  await openTab(app, "Plan");
  await app.locator("#planEmpty [data-import]").click();
  await app.locator("#importText").fill(LIST);
  await app.locator("#importAdd").click();
}
const topics = (app: Page) => app.locator("#planTopics .topic-name > span:first-child").allInnerTexts();
const topic = (app: Page, name: string) => app.locator("#planTopics .topic", { hasText: name });

test("groups near-duplicates, counts them once and orders topics by priority", async ({ app }) => {
  await openPlan(app);
  expect(await topics(app)).toEqual(["buy trainers", "static site generator", "mystery"]);
  await expect(app.locator("#planHeadline dl")).toContainText("Searches a month9,480");
  await expect(app.locator("#planOnce")).toContainText("would have given 10,440");
  await topic(app, "static site generator").locator("summary").click();
  await expect(topic(app, "static site generator").locator("tbody tr")).toHaveCount(3);
  await expect(topic(app, "static site generator").getByText("same search as “static site generator”")).toHaveCount(2);
  await expect(topic(app, "mystery").locator(".topic-score")).toContainText("—");
});

test("intent, tags and notes can be edited, and are remembered", async ({ app }) => {
  await openPlan(app);
  await topic(app, "buy trainers").locator("summary").click();
  const intent = app.getByLabel("Intent of buy trainers");
  await expect(intent.locator("option").first()).toHaveText("Transactional (auto)");
  await intent.focus();
  await intent.selectOption("Navigational");
  await expect(intent).toBeFocused();
  await expect(topic(app, "buy trainers").locator(".topic-intent")).toContainText("Navigational");
  await app.getByLabel("Tags for buy trainers").fill("spring, shop , spring");
  await app.getByLabel("Note for buy trainers").fill("ask Sa");
  // The click that ends an edit still works.
  await topic(app, "static site generator").locator("summary").click();
  await expect(topic(app, "static site generator").locator("tbody")).toBeVisible();
  await app.locator("#planTag").selectOption("spring");
  expect(await topics(app)).toEqual(["buy trainers"]);
  // Reloading in the middle of an edit keeps it.
  await app.getByLabel("Note for buy trainers").click();
  await app.keyboard.press("End");
  await app.keyboard.type("m");
  await app.reload();
  await topic(app, "buy trainers").locator("summary").click();
  await expect(app.getByLabel("Tags for buy trainers")).toHaveValue("spring, shop");
  await expect(app.getByLabel("Note for buy trainers")).toHaveValue("ask Sam");
});

test("changing a weight changes the order, and each project keeps its own", async ({ app }) => {
  await openPlan(app);
  await app.getByText("How the priority score works").click();
  await expect(app.locator("#scoreExample")).toContainText("Volume 79 ×");
  for (const part of ["Volume", "Intent", "Trend"]) await app.getByRole("slider", { name: part }).fill("0");
  expect(await topics(app)).toEqual(["static site generator", "buy trainers", "mystery"]);
  await app.reload();
  expect((await topics(app))[0]).toBe("static site generator");
  await app.getByText("How the priority score works").click();
  await app.locator("#weightsReset").click();
  expect((await topics(app))[0]).toBe("buy trainers");
});

test("trends join the score, and a wrong article can be left out", async ({ app }) => {
  await openPlan(app);
  await app.getByRole("button", { name: "Check trends (3)" }).click();
  await expect(app.locator("#status")).toHaveText("Checked the trend for 3 topics.");
  await expect(app.locator("#planTrends")).toBeDisabled();
  const trainers = topic(app, "buy trainers");
  await expect(trainers.locator("summary")).toContainText("+10%");
  await trainers.locator("summary").click();
  await expect(trainers).toContainText("Views of Wikipedia as a whole: -20% year on year.");
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator("#planExport").click()]);
  const lines = readFileSync(await download.path(), "utf8").trim().split(/\r?\n/);
  expect(lines[0]).toContain("trend_year_on_year_pct,wikipedia_year_on_year_pct,google_position,priority,tags,note");
  expect(lines[1]).toContain("buy trainers,us,,9000,3,,transactional,rules,10,-20,");
  expect(lines).toHaveLength(6);
  await trainers.getByRole("button", { name: /Wrong article/ }).click();
  await expect(trainers.locator("summary")).not.toContainText("+10%");
  await expect(trainers).toContainText("No data for trend");
});

test("a brief holds the cluster, intent, questions and seasonality, and downloads", async ({ app }) => {
  await openPlan(app);
  await topic(app, "static site generator").locator("summary").click();
  await app.getByRole("button", { name: "Create brief for static site generator" }).click();
  const page = app.locator("#briefPage");
  await expect(page.locator("h3")).toHaveText("static site generator");
  for (const text of ["480 searches a month", "same search as", "how static site generator one", "Fairly steady through the year."]) await expect(page).toContainText(text);
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator("#briefDownload").click()]);
  expect(download.suggestedFilename()).toBe("brief-static-site-generator.md");
  expect(readFileSync(await download.path(), "utf8")).toContain("| static site generator | 480 | $7.83 |");
});

test("Trends: compares topics on one chart, and opens one on its own", async ({ app }) => {
  await openTab(app, "Trends");
  await search(app, "solar, wind");
  await expect(app.locator("#compareHeadline h2")).toHaveText("solar vs wind");
  await expect(app.locator("#comparePlot path.line")).toHaveCount(2);
  await expect(app.locator("#compareLegend li")).toHaveText(["solar", "wind"]);
  await expect(app.locator("#compareOverall")).toContainText("-20%");
  await app.getByRole("radio", { name: "% of own peak" }).click();
  await expect(app.locator("#comparePlot svg")).toContainText("100%");
  await app.locator("#comparePlot .hit").hover();
  await expect(app.locator("#comparePlot .chart-tip")).toContainText("wind");
  await app.getByRole("button", { name: "See wind on its own" }).click();
  await expect(app.locator("#trendTitle")).toHaveText("wind article");
  await expect(app.locator("#compareResults")).toBeHidden();
});

test("Questions: groups searched questions, and saves the ticked ones", async ({ app }) => {
  await openTab(app, "Questions");
  await search(app, "sourdough");
  const how = app.locator(".asked-group", { hasText: "How" }).first();
  await expect(how.locator("li")).toHaveText(["how sourdough one", "how sourdough two"]);
  await how.getByLabel("how sourdough one").check();
  await app.locator("#questionsAdd").click();
  await expect(app.locator("#status")).toContainText("Added 1 keyword");
});

test("My site: opportunities, movers and brand searches", async ({ app }) => {
  const day = (week: number) => `/Date(${Date.UTC(2026, 10, 1 + week * 7)})/`;
  const line = (Query: string, week: number, Impressions: number, AvgImpressionPosition: number) => ({ Query, Date: day(week), Impressions, Clicks: 1, AvgImpressionPosition });
  await app.route("**/bing/GetQueryStats*", (r) =>
    r.fulfill({ json: { d: [0, 1].flatMap((w) => [line("example login", w, 100, 1), line("widgets", w, w ? 90 : 30, 8), line("gadgets", w, w ? 20 : 80, 30)]) } }));
  await saveBingKey(app);
  await openTab(app, "My site");
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  const names = () => app.locator("#siteResults tbody .kw").allInnerTexts();
  await app.getByRole("button", { name: "Within reach (1)" }).click();
  expect(await names()).toEqual(["widgets"]);
  await app.getByRole("button", { name: "Falling (1)" }).click();
  expect(await names()).toEqual(["gadgets"]);
  await app.getByRole("button", { name: "All (3)" }).click();
  await expect(app.locator("#siteBrand")).toHaveValue("example");
  await app.locator("#siteBrandFilter").selectOption("without");
  expect(await names()).toEqual(["widgets", "gadgets"]);
  await expect(app.locator("#siteResults .table-wrap tbody")).toContainText("+200%");
});
