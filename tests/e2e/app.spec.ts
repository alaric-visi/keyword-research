import { expect, openTab, saveBingKey, search, test } from "./fixtures";

const status = "#status";

test("Volumes: looks up a keyword and lists related ones", async ({ app }) => {
  await search(app, "static site generator");
  await expect(app.locator("#resultsSection tbody tr")).toHaveCount(2);
  await expect(app.locator("#resultsSection tbody")).toContainText("480");
});

test("Ideas: merges autocomplete suggestions", async ({ app }) => {
  await openTab(app, "Ideas");
  await search(app, "council tax");
  await expect(app.locator("#ideasResults tbody")).toContainText("council tax one");
  await expect(app.locator(status)).toContainText("Found");
});

test("Trends: charts an article", async ({ app }) => {
  await openTab(app, "Trends");
  await search(app, "solar panels");
  await expect(app.locator("#trendTitle")).toHaveText("solar panels article");
  await expect(app.locator("#trendStrip svg")).toBeVisible();
});

test("Questions: lists both sources", async ({ app }) => {
  await openTab(app, "Questions");
  await search(app, "headless cms");
  await expect(app.locator("#seList")).toContainText("How do I?");
  await expect(app.locator("#hnList")).toContainText("Ask HN: Why?");
});

test("My site: totals the site's searches", async ({ app }) => {
  await saveBingKey(app);
  await openTab(app, "My site");
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  await expect(app.locator("#siteResults tbody")).toContainText("widgets");
  await expect(app.locator("#siteResults tbody")).toContainText("5.0%");
  await expect(app.locator("#siteStrip")).toContainText("aren't enough figures yet");
});

test("B1: malformed saved data doesn't stop the app starting", async ({ app }) => {
  await app.evaluate(() => localStorage.setItem("kx.rows", '{"v":2}'));
  await app.reload();
  await expect(app.locator("#country option").first()).toBeAttached();
  await openTab(app, "Ideas");
  await expect(app.getByRole("tab", { name: "Ideas" })).toHaveAttribute("aria-selected", "true");
});

test("B2: a failed questions search is reported as an error", async ({ app }) => {
  await app.route(/stackexchange|algolia/, (r) => r.abort());
  await openTab(app, "Questions");
  await search(app, "headless cms");
  await expect(app.locator(status)).toHaveClass(/error/);
  await expect(app.locator(status)).not.toContainText("0 questions");
});

for (const [tab, typed] of [["Trends", "solar panels, wind, heat pumps, sourdough"], ["Questions", "solar panels, sourdough"]]) {
  test(`B5: ${tab} says which topics it didn't search`, async ({ app }) => {
    await openTab(app, tab);
    await search(app, typed);
    await expect(app.locator(status)).toContainText("“sourdough” wasn't searched");
  });
}

test("B6: the API key drawer can be closed and reopened", async ({ app }) => {
  const drawer = app.locator("#keyPanel");
  await app.locator("#keyPill").click();
  await expect(app.locator("#keyInput")).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(app.locator("#keyPill")).toBeFocused();
  await app.locator("#keyPill").click();
  await app.locator("#keyPanelClose").click();
  await expect(drawer).toBeHidden();
});

test("B7: nothing in the header overlaps, and the page never scrolls sideways", async ({ app }) => {
  await search(app, "static site generator");
  await expect(app.locator("#volumeStrip svg")).toBeVisible();
  await app.locator("#projectPill").click();
  await app.locator("#projectName").fill("A client with quite a long name, Europe and Asia");
  await app.locator("#projectPanelClose").click();
  for (const width of [320, 375, 640, 641, 760, 761, 860, 861, 1080, 1300, 1301, 1440, 1920]) {
    await app.setViewportSize({ width, height: 800 });
    const problems = await app.locator(".app-header").evaluate((header) => {
      const boxes = [".back-link", ".app-title", ".tabs", "#projectPill", "#keyPill", "#btn-about"].map((sel) => header.querySelector(sel)!.getBoundingClientRect());
      const overlaps = boxes.some((a, i) => boxes.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
      return { overlaps, sideways: document.documentElement.scrollWidth > window.innerWidth };
    });
    expect(problems, `at ${width}px`).toEqual({ overlaps: false, sideways: false });
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("B8: searching brings the results into view", async ({ app }) => {
    await search(app, "static site generator");
    await expect(app.locator("#headlineKeyword")).toBeInViewport();
    await expect(app.locator("#headlineFigures")).toBeInViewport();
  });

  test("the options start folded away, and open", async ({ app }) => {
    await expect(app.locator("#sourceSeg")).toBeHidden();
    await app.getByText("Options", { exact: true }).click();
    await expect(app.locator("#sourceSeg")).toBeVisible();
  });
});
