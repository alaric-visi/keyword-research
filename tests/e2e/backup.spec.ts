import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openTab, startWith, test } from "./fixtures";

const row = (keyword: string, more: object = {}) => ({ id: `us:${keyword}`, keyword, country: "us", volume: 10, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true, tags: [], note: "", intent: null, ...more });
const status = (app: Page) => app.locator("#backupStatus");

async function backUp(app: Page, button: string): Promise<{ name: string; text: string }> {
  if (!(await app.locator("#projectPanel").isVisible())) await app.locator("#projectPill").click();
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator(button).click()]);
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), "utf8") };
}

async function restore(app: Page, text: string): Promise<void> {
  if (!(await app.locator("#projectPanel").isVisible())) await app.locator("#projectPill").click();
  await app.locator("#backupFile").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(text) });
}
const projects = (app: Page) => app.locator("#projectList button");

test("everything comes back in an empty browser, without the API keys", async ({ app }) => {
  await startWith(app, {
    "kx.projects": [{ id: "first", name: "Acme", notes: "Launch in March" }, { id: "p2", name: "Bolt", notes: "" }], "kx.rows": [row("anvils", { tags: ["metal"], note: "ask Sam" })], "kx.rows.p2": [row("nuts"), row("screws")],
  });
  await app.evaluate(() => localStorage.setItem("kx.apiKey", "sd_live_private"));
  const { name, text } = await backUp(app, "#backupAll");
  expect(name).toMatch(/^all-projects-backup-\d{4}-\d\d-\d\d\.json$/);
  expect(text).not.toContain("sd_live_private");
  await app.evaluate(() => localStorage.clear());
  await app.reload();
  await restore(app, text);
  await expect(status(app)).toHaveText("Restored “Acme”, “Bolt”.");
  await expect(projects(app)).toHaveText(["Acme1 keyword", "Bolt2 keywords"]); // The empty starting project has made way.
  await app.reload();
  await openTab(app, "Plan");
  await expect(app.locator("#planNotes")).toHaveText("Launch in March");
  await app.locator("#planTopics summary").click();
  await expect(app.getByLabel("Note for anvils")).toHaveValue("ask Sam");
  await expect(app.getByLabel("Tags for anvils")).toHaveValue("metal");
});

test("restoring never replaces a project that's already there", async ({ app }) => {
  await startWith(app, { "kx.rows": [row("tea")] });
  const { name, text } = await backUp(app, "#backupOne");
  expect(name).toContain("My-keywords-backup-");
  await restore(app, text);
  await expect(projects(app)).toHaveText(["My keywords1 keyword", "My keywords (2)1 keyword"]);
  await expect(app.locator("#projectPillText")).toHaveText("My keywords (2)");
});

test("a file that isn't a backup changes nothing, and says why", async ({ app }) => {
  await restore(app, "keyword,volume\ntea,10");
  await expect(status(app)).toContainText("That isn't a backup from this app.");
  await expect(projects(app)).toHaveCount(1);
});

test("with no room for all of it, nothing is restored", async ({ app }) => {
  await startWith(app, { "kx.rows": [row("tea")] });
  const { text } = await backUp(app, "#backupOne");
  const backup = JSON.parse(text) as { projects: object[] };
  backup.projects.push({ ...backup.projects[0], name: "Second" });
  await app.evaluate(() => {
    const set = Storage.prototype.setItem;
    let lists = 0;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("kx.rows.") && ++lists === 2) throw new DOMException("full", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await restore(app, JSON.stringify(backup));
  await expect(status(app)).toContainText("nothing was restored");
  await expect(projects(app)).toHaveCount(1);
  expect(await app.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("kx.rows.")))).toEqual([]);
});
