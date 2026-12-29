import type { Page } from "@playwright/test";
import { expect, openTab, saveBingKey, search, startWith, test } from "./fixtures";

const rowNames = (app: Page) => app.locator("#resultsSection tbody .kw").allInnerTexts();
const saved = (keyword: string, more: object = {}) => ({ id: `us:${keyword}`, keyword, country: "us", volume: 100, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true, ...more });

async function startProject(app: Page, name: string): Promise<void> {
  await app.locator("#projectPill").click();
  await app.locator("#projectNew").fill(name);
  await app.locator("#projectAdd").click();
  await expect(app.locator("#projectPanel")).toBeHidden();
}

async function importText(app: Page, text: string): Promise<void> {
  await app.locator("[data-import]:visible").first().click();
  await app.locator("#importText").fill(text);
  await app.locator("#importAdd").click();
}

test("lists saved before projects existed are kept as the first project", async ({ app }) => {
  await startWith(app, { "kx.rows": [saved("old one")] });
  await expect(app.locator("#projectPillText")).toHaveText("My keywords");
  expect(await rowNames(app)).toEqual(["old one"]);
  await startProject(app, "Acme");
  await expect(app.locator("#empty")).toBeVisible();
  await search(app, "anvils");
  await expect(app.locator("#resultsSection tbody")).toContainText("best anvils");
  await app.reload();
  await expect(app.locator("#projectPillText")).toHaveText("Acme");
  await app.locator("#projectPill").click();
  await app.getByRole("button", { name: "My keywords 1 keyword" }).click();
  await expect(app.getByRole("button", { name: "My keywords 1 keyword" })).toBeFocused();
  await app.locator("#projectPanelClose").click();
  expect(await rowNames(app)).toEqual(["old one"]);
});

test("a project can be renamed, given notes and deleted, but never the last one", async ({ app }) => {
  await startProject(app, "Acme");
  await importText(app, "anvils");
  await app.locator("#projectPill").click();
  await app.locator("#projectName").fill("Acme Ltd");
  await app.locator("#projectNotes").fill("Launch in March");
  await app.locator("#projectName").focus();
  await expect(app.locator("#projectPillText")).toHaveText("Acme Ltd");
  await app.reload();
  await openTab(app, "Plan");
  await expect(app.locator("#planNotes")).toHaveText("Launch in March");
  app.on("dialog", (d) => void d.accept());
  await app.locator("#projectPill").click();
  await app.locator("#projectDelete").click();
  await expect(app.locator("#projectPillText")).toHaveText("My keywords");
  await expect(app.locator("#projectDelete")).toBeDisabled();
  expect(await app.evaluate(() => Object.keys(localStorage).filter((k) => /^kx\.(rows|bingRows)\./.test(k)))).toEqual([]);
});

test("keywords survive if the list of projects is damaged", async ({ app }) => {
  await startWith(app, { "kx.projects": { broken: true }, "kx.rows.pabc": [saved("rescued")], "kx.rows": [saved("first")] });
  await app.locator("#projectPill").click();
  await expect(app.locator("#projectList")).toContainText("My keywords");
  await app.getByRole("button", { name: "Recovered project 1 keyword" }).click();
  await app.locator("#projectPanelClose").click();
  expect(await rowNames(app)).toEqual(["rescued"]);
});

test("importing removes repeats, keeps figures already known, and shows gaps as gaps", async ({ app }) => {
  await startWith(app, { "kx.rows": [saved("boots")] });
  await app.locator("[data-import]:visible").first().click();
  await expect(app.locator("#importText")).toBeFocused();
  await expect(app.locator("#importAdd")).toBeDisabled();
  await app.locator("#importFile").setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("Keyword,Volume\nboots,999\nshoes,\nShoes,\nsocks,50") });
  await expect(app.locator("#importPreview")).toHaveText("3 keywords, with volume. 1 repeat removed. 1 is already in this project; only missing figures will be filled in.");
  await app.locator("#importAdd").click();
  await expect(app.locator("#status")).toHaveText("Added 2 keywords to “My keywords”. 1 was already there.");
  expect(await rowNames(app)).toEqual(["boots", "socks", "shoes"]);
  await expect(app.locator("#resultsSection tbody tr").first()).toContainText("100");
  await expect(app.locator("#resultsSection [data-waiting] p")).toContainText("1 keyword has no figures yet.");
});

test("waiting keywords are looked up within the allowance, and the rest are kept", async ({ app }) => {
  const asked: string[] = [];
  app.on("request", (r) => r.url().includes("/v1/keyword?") && asked.push(new URL(r.url()).searchParams.get("q")!));
  await importText(app, Array.from({ length: 23 }, (_, i) => `word${i}`).concat("best word0").join("\n"));
  const waiting = app.locator("#resultsSection [data-waiting]");
  await expect(waiting.locator("p")).toContainText("24 keywords have no figures yet.");
  await waiting.getByRole("button", { name: "Look up next 20" }).click();
  await expect(app.locator("#status")).toContainText("Looked up 20 keywords.");
  expect(asked).toHaveLength(20);
  // "best word0" was filled in from word0's related keywords, so only three are left.
  await expect(waiting.locator("p")).toContainText("3 keywords have no figures yet.");
  await expect(waiting.locator("p")).toContainText("Your list is saved");
  await expect(waiting.getByRole("button")).toBeDisabled();
});

test("ticked ideas and site searches can be saved without using lookups", async ({ app }) => {
  await saveBingKey(app);
  await openTab(app, "My site");
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  await app.getByRole("checkbox", { name: "Select widgets" }).check();
  await app.getByRole("button", { name: "Add to project (1)" }).click();
  await expect(app.locator("#status")).toContainText("Added 1 keyword to “My keywords”.");
  await openTab(app, "Volumes");
  expect(await rowNames(app)).toEqual(["widgets"]);
});
