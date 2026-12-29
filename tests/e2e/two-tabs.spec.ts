// The app open in two browser tabs at once, sharing the same saved data.

import type { Page } from "@playwright/test";
import { expect, fakeProviders, openTab, search, startWith, test } from "./fixtures";

const row = (keyword: string, volume: number | null = 10) => ({ id: `us:${keyword}`, keyword, country: "us", volume, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true, tags: [], note: "", intent: null });
const PROJECTS = [{ id: "first", name: "One", notes: "" }, { id: "p2", name: "Two", notes: "" }];

async function secondTab(app: Page): Promise<Page> {
  const other = await app.context().newPage();
  await fakeProviders(other);
  await other.goto("/");
  return other;
}

async function add(page: Page, keywords: string): Promise<void> {
  await openTab(page, "Plan");
  await page.locator("[data-import]:visible").first().click();
  await page.locator("#importText").fill(keywords);
  await page.locator("#importAdd").click();
}

const saved = (page: Page, key: string) => page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? "[]") as { keyword?: string; name?: string; note?: string }[]).map((x) => x.keyword ?? x.name), key);
const topics = (page: Page) => page.locator("#planTopics .topic-name > span:first-child");

test("keywords added or removed in either tab are kept, and show in both", async ({ app }) => {
  await startWith(app, { "kx.rows": [row("tea"), row("old mug")] });
  const other = await secondTab(app);
  await add(app, "bicycle");
  await add(other, "guitar");
  expect((await saved(app, "kx.rows")).sort()).toEqual(["bicycle", "guitar", "old mug", "tea"]);
  await expect(topics(app)).toHaveCount(4);
  await openTab(app, "Volumes");
  await app.getByRole("button", { name: "Remove old mug" }).click();
  await expect(topics(other)).toHaveCount(3);
  await add(other, "piano");
  expect((await saved(app, "kx.rows")).sort()).toEqual(["bicycle", "guitar", "piano", "tea"]);
});

test("a project started in one tab survives a change to projects in the other", async ({ app }) => {
  const other = await secondTab(app);
  await app.locator("#projectPill").click();
  await app.locator("#projectNew").fill("New client");
  await app.locator("#projectNew").press("Enter");
  await other.locator("#projectPill").click();
  await other.locator("#projectNotes").fill("call Monday");
  await other.locator("#projectNotes").blur();
  expect(await saved(app, "kx.projects")).toEqual(["My keywords", "New client"]);
  await expect(other.locator("#projectList button")).toHaveCount(2);
  await expect(other.locator("#projectPillText")).toHaveText("My keywords");
});

test("a note being typed isn't lost when the other tab saves", async ({ app }) => {
  await startWith(app, { "kx.rows": [row("tea")] });
  const other = await secondTab(app);
  await openTab(app, "Plan");
  await app.locator("#planTopics summary").first().click();
  const tags = app.getByLabel("Tags for tea");
  await tags.click();
  await app.keyboard.type("drinks, ");
  await add(other, "guitar");
  await expect(topics(app)).toHaveCount(2);
  await expect(tags).toBeFocused();
  await app.keyboard.type("hot");
  await expect(tags).toHaveValue("drinks, hot");
  await tags.blur();
  await app.reload();
  await expect(topics(app)).toHaveCount(2);
  await app.locator("#planTopics .topic", { hasText: "tea" }).locator("summary").click();
  await expect(tags).toHaveValue("drinks, hot");
});

test("deleting a project closes it in the other tab, and it stays deleted", async ({ app }) => {
  await startWith(app, { "kx.projects": PROJECTS, "kx.project": "p2", "kx.rows": [row("tea")], "kx.rows.p2": [row("guitar")] });
  const other = await secondTab(app);
  app.on("dialog", (d) => void d.accept());
  await app.locator("#projectPill").click();
  await app.locator("#projectDelete").click();
  await expect(other.locator("#projectPillText")).toHaveText("One");
  await add(other, "bicycle");
  expect((await saved(app, "kx.rows")).sort()).toEqual(["bicycle", "tea"]);
  expect(await other.evaluate(() => localStorage.getItem("kx.rows.p2"))).toBeNull();
  await other.reload();
  expect(await saved(other, "kx.projects")).toEqual(["One"]);
});

test("a lookup running when its project is deleted elsewhere never lands in another project", async ({ app }) => {
  await startWith(app, { "kx.projects": PROJECTS, "kx.project": "p2", "kx.rows": [row("tea")], "kx.rows.p2": [row("guitar")] });
  const other = await secondTab(app);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await other.route("https://api.seodata.dev/v1/keyword?*", async (r) => {
    await held;
    await r.fallback();
  });
  await search(other, "piano");
  await expect(other.locator("#status")).toContainText("Looking up");
  app.on("dialog", (d) => void d.accept());
  await app.locator("#projectPill").click();
  await app.locator("#projectDelete").click();
  await expect(app.locator("#projectPillText")).toHaveText("One");
  answer();
  await expect(other.locator("#projectPillText")).toHaveText("One");
  expect(await saved(other, "kx.rows")).toEqual(["tea"]);
});
