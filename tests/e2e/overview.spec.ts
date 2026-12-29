import { expect, openTab, saveBingKey, search, test } from "./fixtures";

test("Ideas: the headline counts ideas and those found in several sources", async ({ app }) => {
  await openTab(app, "Ideas");
  await search(app, "council tax");
  await expect(app.locator("#ideasHeadline h2")).toHaveText("council tax");
  await expect(app.locator("#status")).toContainText("Found");
  const total = await app.locator("#ideasResults tbody tr").count();
  await expect(app.locator("#ideasHeadline dl")).toContainText(`Ideas found${total}`);
  await expect(app.locator("#ideasHeadline dl")).toContainText("United States");
});

test("Trends: shows yearly change, the strip and seasonality", async ({ app }) => {
  await openTab(app, "Trends");
  await search(app, "solar panels");
  const figures = app.locator("#trendHeadline dl");
  await expect(figures).toContainText("Views a month1,295");
  await expect(figures).toContainText("Year on year+10%");
  await expect(app.locator("#trendStrip svg")).toHaveAttribute("aria-label", /Starts at Jan 2023 · 1,000.*latest Dec 2025 · 1,350/);
  await expect(app.locator("#trendStrip svg")).toContainText("2024");
  await expect(app.locator("#trendSeason li")).toHaveCount(12);
  await expect(app.locator("#seasonSummary")).toHaveText("Fairly steady through the year.");
  await expect(app.locator("#trendCount")).toHaveText("36 months of views");
});

test("Trends: another matching article can be chosen from the keyboard", async ({ app }) => {
  await app.route(/wikipedia\.org/, (r) =>
    r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { query: { search: [{ title: "Solar panel", snippet: "" }, { title: "Solar cell", snippet: "" }] } } }));
  await openTab(app, "Trends");
  await search(app, "solar panels");
  await expect(app.locator("#trendTitle")).toHaveText("Solar panel");
  const other = app.getByRole("button", { name: "Solar cell" });
  await other.focus();
  await app.keyboard.press("Enter");
  await expect(app.locator("#trendTitle")).toHaveText("Solar cell");
  await expect(other).toHaveAttribute("aria-pressed", "true");
  await expect(other).toBeFocused();
});

test("Trends: an article with no views says so", async ({ app }) => {
  await app.route(/wikimedia/, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { items: [] } }));
  await openTab(app, "Trends");
  await search(app, "solar panels");
  await expect(app.locator("#trendStrip")).toContainText("Nobody has viewed this article");
  await expect(app.locator("#trendDetail")).toBeHidden();
});

test("Questions: the headline counts each source, and says when one is down", async ({ app }) => {
  await app.route(/algolia/, (r) => r.abort());
  await openTab(app, "Questions");
  await search(app, "headless cms");
  const figures = app.locator("#questionsHeadline dl");
  await expect(figures).toContainText("Questions searched for20");
  await expect(figures).toContainText("Stack Exchange1");
  await expect(figures).toContainText("Hacker NewsUnavailable");
});

test("My site: adds every search together, and draws them week by week", async ({ app }) => {
  const day = (week: number) => `/Date(${Date.UTC(2026, 10, 1 + week * 7)})/`;
  await app.route("**/bing/GetQueryStats*", (r) =>
    r.fulfill({ json: { d: [0, 1, 2].flatMap((week) => [
      { Query: "widgets", Date: day(week), Impressions: 100 * (week + 1), Clicks: 10, AvgImpressionPosition: 2 },
      { Query: "gadgets", Date: day(week), Impressions: 100, Clicks: 2, AvgImpressionPosition: 6 },
    ]) } }));
  await saveBingKey(app);
  await openTab(app, "My site");
  await expect(app.locator("#siteLoad")).toHaveClass("btn-primary-action");
  await app.locator("#siteLoad").click();
  await expect(app.locator("#siteQueries")).toHaveClass("btn-primary-action");
  await app.locator("#siteQueries").click();
  await expect(app.locator("#siteHeadline h2")).toHaveText("example.com");
  const figures = app.locator("#siteHeadline dl");
  await expect(figures).toContainText("Bing impressions900");
  await expect(figures).toContainText("Clicks36");
  await expect(figures).toContainText("CTR4.0%");
  await expect(figures).toContainText("Average position3.3");
  await expect(app.locator("#siteStrip svg")).toHaveAttribute("aria-label", /impressions per week\. Starts at Nov 1, 2026 · 200, .*latest Nov 15, 2026 · 400/);
});

test("My site: a site without data keeps the empty screen", async ({ app }) => {
  await app.route("**/bing/GetQueryStats*", (r) => r.fulfill({ json: { d: [] } }));
  await saveBingKey(app);
  await openTab(app, "My site");
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  await expect(app.locator("#status")).toContainText("no search data");
  await expect(app.locator("#siteResults")).toBeHidden();
  await expect(app.locator("#siteEmpty")).toBeVisible();
});
