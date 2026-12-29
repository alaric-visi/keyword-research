import { expect, saveBingKey, search, startWith, test } from "./fixtures";

const keyword = "#headlineKeyword";
const strip = "#volumeStrip .strip-plot";

test("a searched keyword becomes the headline, with its figures and strip", async ({ app }) => {
  await search(app, "static site generator");
  await expect(app.locator(keyword)).toHaveText("static site generator");
  await expect(app.locator("#headlineFigures")).toContainText("480");
  await expect(app.locator("#headlineFigures")).toContainText("Low · 0.12");
  await expect(app.locator(`${strip} svg`)).toHaveAttribute("aria-label", /Starts at Jan 2023 · 1,000, peaks at Dec 2025 · 1,350, latest Dec 2025 · 1,350/);
  await expect(app.locator("#volumeStrip figcaption")).toContainText("Not search volume");
  await expect(app.locator("#volumeStrip figcaption a")).toHaveAttribute("href", "https://en.wikipedia.org/wiki/static_site_generator_article");
  await app.locator("#volumeStrip summary").click();
  await expect(app.locator("#volumeStrip details tbody tr")).toHaveCount(36);
});

test("choosing a keyword in the table shows it at the top and keeps the focus", async ({ app }) => {
  await search(app, "solar panels");
  const related = app.getByRole("button", { name: "best solar panels", exact: true });
  await related.click();
  await expect(app.locator(keyword)).toHaveText("best solar panels");
  await expect(app.locator("#headlineFigures")).toContainText("Not looked up");
  await expect(related).toBeFocused();
  await expect(related).toHaveAttribute("aria-pressed", "true");
  await app.getByRole("button", { name: "Remove best solar panels" }).click();
  await expect(app.locator(keyword)).toHaveText("solar panels");
});

test("several searched keywords can be switched between", async ({ app }) => {
  await search(app, "first, second");
  await expect(app.locator(keyword)).toHaveText("first");
  await app.locator("#searchedKeywords").getByRole("button", { name: "second" }).click();
  await expect(app.locator(keyword)).toHaveText("second");
});

test("without an article, or when Wikipedia is down, the figures still show", async ({ app }) => {
  await app.route(/wikipedia\.org/, (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { query: { search: [] } } }));
  await search(app, "obscure thing");
  await expect(app.locator(strip)).toContainText("No Wikipedia article matches “obscure thing”");
  await app.route(/wikipedia\.org/, (r) => r.abort());
  await search(app, "another thing");
  await expect(app.locator(strip)).toContainText("Couldn't load topic interest", { timeout: 10_000 });
  await expect(app.locator("#headlineFigures")).toContainText("480");
  await expect(app.locator("#status")).toHaveClass(/ok/);
});

test("a slow strip never replaces a newer one", async ({ app }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await app.route(/srsearch=slow/, async (r) => {
    await held;
    await r.fallback();
  });
  await search(app, "slow, quick");
  await app.locator("#searchedKeywords").getByRole("button", { name: "quick" }).click();
  await expect(app.locator("#volumeStrip figcaption")).toContainText("quick article");
  release();
  await app.waitForTimeout(200);
  await expect(app.locator("#volumeStrip figcaption")).toContainText("quick article");
});

test("Bing keywords draw their own weekly figures", async ({ app }) => {
  await startWith(app, { "kx.source": "bing" });
  await saveBingKey(app);
  await search(app, "solar panels");
  await expect(app.locator("#bingRowCount")).toHaveText("1 keyword");
  await expect(app.locator("#headlineFigures")).toContainText("Bing impressions a week");
  await expect(app.locator(`${strip} svg`)).toHaveAttribute("aria-label", /impressions per week/);
  await app.locator(strip).hover();
  await expect(app.locator(`${strip} .chart-tip`)).toContainText("impressions");
});

test("a saved Bing list opens with its busiest keyword at the top", async ({ app }) => {
  const saved = (keyword: string, impressions: number) => ({
    id: `us|${keyword}`,
    keyword,
    country: "us",
    language: "en-US",
    fetchedAt: "2026-12-20T00:00:00Z",
    weeks: ["2026-12-06", "2026-12-13"].map((date) => ({ date, impressions, broadImpressions: impressions * 4 })),
  });
  await startWith(app, { "kx.source": "bing", "kx.bingRows": [saved("quiet", 10), saved("busy", 900)] });
  await expect(app.locator(keyword)).toHaveText("busy");
  await expect(app.locator("#headlineFigures")).toContainText("900");
  await expect(app.locator(`${strip} svg`)).toBeVisible();
});
