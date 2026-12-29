import { readFileSync } from "node:fs";
import { expect, openKeys, openTab, saveBingKey, search, startWith, test } from "./fixtures";

const status = "#status";
const PROVIDERS = /api\/keyword-research|seodata|datamuse|wikipedia|wikimedia|stackexchange|algolia/;

test.describe("when every provider is down", () => {
  for (const tab of ["Volumes", "Ideas", "Trends", "Questions"]) {
    test(`${tab} shows an error`, async ({ app }) => {
      await app.route(PROVIDERS, (r) => r.abort());
      await openTab(app, tab);
      await search(app, "solar panels");
      await expect(app.locator(status)).toHaveClass(/error/, { timeout: 10_000 });
      await expect(app.locator("#cancelBtn")).toBeHidden();
    });
  }
  test("My site shows an error", async ({ app }) => {
    await app.route(PROVIDERS, (r) => r.abort());
    await saveBingKey(app);
    await openTab(app, "My site");
    await app.locator("#siteLoad").click();
    await expect(app.locator(status)).toHaveClass(/error/, { timeout: 10_000 });
  });
});

test("Trends still offers other articles when one can't be loaded", async ({ app }) => {
  await app.route(/wikimedia/, (r) => r.abort());
  await openTab(app, "Trends");
  await search(app, "solar panels");
  await expect(app.locator(status)).toHaveClass(/error/, { timeout: 10_000 });
  await app.unroute(/wikimedia/);
  await app.getByRole("button", { name: "solar panels article" }).click();
  await expect(app.locator("#trendStrip svg")).toBeVisible();
});

test("reaching the daily limit corrects the allowance shown", async ({ app }) => {
  await app.route(/v1\/keyword\?/, (r) => r.fulfill({ status: 429, headers: { "access-control-allow-origin": "*" }, json: { error: "rate_limited" } }));
  await search(app, "solar panels");
  await expect(app.locator(status)).toContainText("used today's 20");
  await expect(app.locator("body")).toContainText("About 0 lookups left today");
});

test("Cancel stops a batch and keeps what was found", async ({ app }) => {
  await app.route(/v1\/keyword\?q=second/, () => {}); // Never answers.
  await search(app, "first, second, third");
  await expect(app.locator(status)).toContainText("second");
  await app.locator("#cancelBtn").click();
  await expect(app.locator(status)).toContainText("Cancelled. 2 keywords weren't looked up.");
  await expect(app.locator("#resultsSection tbody")).toContainText("first");
});

test("a batch bigger than the allowance asks first", async ({ app }) => {
  await app.evaluate(() => localStorage.setItem("kx.anonUsage", JSON.stringify({ day: new Date().toISOString().slice(0, 10), used: 19 })));
  await app.reload();
  await expect(app.locator("body")).toContainText("About 1 lookup left today");
  const asked: string[] = [];
  app.on("dialog", (d) => { asked.push(d.message()); void d.accept(); });
  await search(app, "one, two");
  await expect(app.locator(status)).toContainText("Looked up 1 keyword. 1 keyword wasn't looked up.");
  expect(asked).toEqual([expect.stringContaining("This needs 2 lookups")]);
});

test("a key seodata.dev doesn't know is flagged when it's saved", async ({ app }) => {
  await openKeys(app);
  await app.locator("#keyInput").fill("sd_live_wrong");
  await app.locator("#keyForm button[type=submit]").click();
  await expect(app.locator("#keyHint")).toContainText("doesn't recognise this key");
});

test("damaged saved entries are skipped, reported and kept", async ({ app }) => {
  const good = { id: "us:kept", keyword: "kept", country: "us", volume: 5, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true };
  const saved = JSON.stringify([good, { id: 7 }]);
  await app.evaluate((s) => localStorage.setItem("kx.rows", s), saved);
  await app.reload();
  await expect(app.locator("#notice")).toContainText("1 saved entry couldn't be read");
  await expect(app.locator("#resultsSection tbody")).toContainText("kept");
  expect(await app.evaluate(() => localStorage.getItem("kx.rows.damaged"))).toBe(saved);
  await app.reload();
  await expect(app.locator("#resultsSection tbody")).toContainText("kept");
  await expect(app.locator("#notice")).toBeHidden();
});

test("a failed backup of damaged data is admitted", async ({ app }) => {
  await app.evaluate(() => localStorage.setItem("kx.rows", '[{"id":7}]'));
  await app.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.endsWith(".damaged")) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await app.reload();
  await expect(app.locator("#notice")).toContainText("no room to keep a copy");
  expect(await app.evaluate(() => localStorage.getItem("kx.rows"))).toBe('[{"id":7}]');
});

test("a slow allowance check doesn't hold up the result", async ({ app }) => {
  await openKeys(app);
  await app.locator("#keyInput").fill("sd_live_test");
  await app.locator("#keyForm button[type=submit]").click();
  await app.locator("#keyPanelClose").click();
  let calls = 0;
  await app.route("https://api.seodata.dev/v1/account", (r) => {
    if (++calls === 1) return r.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { plan: "free", usage: { remaining: 38 } } });
  }); // Later calls never answer.
  await search(app, "solar panels");
  await expect(app.locator(status)).toContainText("Looked up 1 keyword.", { timeout: 3000 });
});

test("B12: a list that can't be saved says so", async ({ app }) => {
  await app.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; });
  await search(app, "static site generator");
  await expect(app.locator("#notice")).toContainText("couldn't save the research list");
});

test("B10: the table and CSV show how old the data is", async ({ app }) => {
  await search(app, "café");
  await expect(app.locator("#resultsSection tbody tr").first()).toContainText("2026");
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator("#exportBtn").click()]);
  const csv = readFileSync(await download.path(), "utf8");
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain("café");
  expect(csv).toContain("2026-11-10");
});

test("nothing on any tab breaks the security policy", async ({ app }) => {
  const problems: string[] = [];
  app.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  await app.reload();
  for (const tab of ["Volumes", "Ideas", "Trends", "Questions"]) {
    await openTab(app, tab);
    await search(app, "solar panels");
    await expect(app.locator(status)).not.toHaveClass(/error/);
    await expect(app.locator("#cancelBtn")).toBeHidden();
  }
  expect(await app.evaluate(() => document.fonts.check("16px 'Inter Variable'"))).toBe(true);
  expect(problems).toEqual([]);
});

test("a trend check that fails says so and stops asking", async ({ app }) => {
  let asked = 0;
  await app.route("https://*.wikipedia.org/**", async (r) => {
    if (++asked > 1) await new Promise((resolve) => setTimeout(resolve, 150));
    await (asked === 1 ? r.fulfill({ status: 400, body: "" }) : r.fallback());
  });
  const topics = ["solar panels", "garden shed", "oak table", "running shoes", "coffee grinder", "mountain bike", "wool rug", "desk lamp"];
  await openTab(app, "Plan");
  await app.locator("#planEmpty [data-import]").click();
  await app.locator("#importText").fill(topics.join("\n"));
  await app.locator("#importAdd").click();
  await expect(app.locator("#planTopics > li")).toHaveCount(topics.length);
  asked = 0;
  await app.locator("#planTrends").click();
  await expect(app.locator("#status")).toContainText("HTTP 400");
  await app.waitForTimeout(700);
  await expect(app.locator("#status")).toContainText("HTTP 400");
  expect(asked).toBeLessThanOrEqual(3);
});

test("Volumes loads nothing until it's opened", async ({ app }) => {
  const asked: string[] = [];
  await app.route("https://*.wikipedia.org/**", (r) => (asked.push(r.request().url()), r.fallback()));
  const row = { id: "us:tea", keyword: "tea", country: "us", volume: 10, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true };
  await startWith(app, { "kx.rows": [row], "kx.tab": "ideas" });
  await expect(app.locator("#ideasEmpty")).toBeVisible();
  await app.waitForTimeout(300);
  expect(asked).toEqual([]);
  await openTab(app, "Volumes");
  await expect(app.locator("#headline")).toContainText("tea");
  await expect(app.locator("#volumeStrip svg").first()).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("a strip changed while its tab was hidden still fits the page", async ({ app }) => {
  const weeks = Array.from({ length: 8 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 5 + i * 7)).toISOString().slice(0, 10), impressions: 100 + i, broadImpressions: 1000 }));
  const list = (keyword: string) => [{ id: `us:${keyword}`, keyword, country: "us", language: "en-US", weeks, fetchedAt: "2026-12-01T00:00:00Z" }];
  await startWith(app, { "kx.source": "bing", "kx.projects": [{ id: "first", name: "One", notes: "" }, { id: "p2", name: "Two", notes: "" }], "kx.bingRows": list("tea"), "kx.bingRows.p2": list("coffee") });
  await expect(app.locator("#headline")).toContainText("tea");
  await openTab(app, "Ideas");
  await app.locator("#projectPill").click();
  await app.locator("#projectList button", { hasText: "Two" }).click();
  await app.locator("#projectPanelClose").click();
  await openTab(app, "Volumes");
  await expect(app.locator("#headline")).toContainText("coffee");
  const fits = () => app.locator("#volumeStrip .strip-plot").evaluate((plot) => Math.abs(plot.querySelector("svg")!.viewBox.baseVal.width - plot.clientWidth) < 2);
  await expect.poll(fits).toBe(true);
});
