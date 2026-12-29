import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import { expect, openTab, startWith, test } from "./fixtures";

const row = (keyword: string, volume: number, more: object = {}) => ({ id: `us:${keyword}`, keyword, country: "us", volume, cpc: 1, competition: null, overlap: null, source: "seed", parents: [], expanded: true, tags: [], note: "", intent: null, ...more });
const ROWS = [row("guitar", 1000), row("bicycle", 900), { ...row("piano", 10), id: "gb:piano", country: "gb" }];
const status = (app: Page) => app.locator("#status");
const button = (app: Page) => app.locator("#planDifficulty");
const topics = (app: Page) => app.locator("#planTopics .topic-name > span:first-child");

interface Asked {
  country: string;
  keywords: string[];
}

/** Fakes DataForSEO, and returns what it was asked. */
async function fake(app: Page, answer: (asked: Asked, r: Route) => Promise<void>): Promise<Asked[]> {
  const asked: Asked[] = [];
  await app.route("**/api/keyword-research/difficulty/check", async (r) => {
    asked.push(r.request().postDataJSON() as Asked);
    await answer(asked[asked.length - 1], r);
  });
  return asked;
}

async function saveLogin(app: Page): Promise<void> {
  await app.locator("#dataForSeoName").fill("me@example.com");
  await app.locator("#dataForSeoInput").fill("test-password");
  await app.locator("#dataForSeoForm button[type=submit]").click();
  await app.locator("#keyPanelClose").click();
}

async function start(app: Page): Promise<void> {
  await startWith(app, { "kx.rows": ROWS });
  await openTab(app, "Plan");
  await button(app).click(); // Without a login, this asks for one.
  await expect(status(app)).toContainText("Add your DataForSEO API login first");
  await saveLogin(app);
}

test("shows the cost first, then difficulty joins the score and is kept", async ({ app }) => {
  const asked = await fake(app, ({ keywords }, r) => r.fulfill({ json: { found: keywords.map((k) => [k, { guitar: 95, bicycle: 5 }[k] ?? null]), cost: 0.0123 } }));
  await start(app);
  await expect(topics(app)).toHaveText(["guitarUS", "bicycleUS", "pianoGB"]);
  const questions: string[] = [];
  app.once("dialog", (d) => (questions.push(d.message()), void d.dismiss()));
  await expect(button(app)).toHaveText("Check difficulty (3)");
  await button(app).click();
  await expect(status(app)).toHaveText("Nothing was checked, and nothing was charged.");
  expect(questions[0]).toContain("Check the ranking difficulty of 3 keywords? DataForSEO will charge your account about $0.02.");
  expect(asked).toEqual([]);

  app.once("dialog", (d) => void d.accept());
  await button(app).click();
  await expect(status(app)).toHaveText("Checked the difficulty of 3 keywords. DataForSEO charged $0.02. It has no figure for 1 of them.");
  expect(asked).toEqual([{ country: "us", keywords: ["guitar", "bicycle"] }, { country: "gb", keywords: ["piano"] }]);
  await expect(topics(app).first()).toHaveText(/bicycle/);
  await expect(button(app)).toBeDisabled(); // Including the one without a figure, so it isn't paid for again.

  await app.reload();
  await expect(topics(app).first()).toHaveText(/bicycle/);
  await expect(button(app)).toHaveText("Check difficulty");
  await app.locator("#planTopics summary").first().click();
  await expect(app.locator("#planTopics .topic").first()).toContainText("Difficulty 95 ×");
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator("#planExport").click()]);
  expect(readFileSync(await download.path(), "utf8")).toMatch(/note,ranking_difficulty,difficulty_checked\n.*bicycle.*,5,\d{4}-\d\d-\d\d\n/);
});

test("figures already paid for are kept when a later request fails", async ({ app }) => {
  const asked = await fake(app, ({ country, keywords }, r) => (country === "us" ? r.fulfill({ json: { found: keywords.map((k) => [k, 50]), cost: 0.01 } }) : r.fulfill({ status: 402, json: { error: "funds" } })));
  await start(app);
  app.on("dialog", (d) => void d.accept());
  await button(app).click();
  await expect(status(app)).toContainText("Your DataForSEO balance is too low.");
  await expect(status(app)).toContainText("Checked the difficulty of 2 keywords. DataForSEO charged $0.01.");
  await expect(button(app)).toHaveText("Check difficulty (1)");
  expect(asked).toHaveLength(2);
});

test("an uncertain failure isn't repeated, and cancelling warns about the charge", async ({ app }) => {
  let hang = false;
  const asked = await fake(app, async (_, r) => {
    if (!hang) await r.fulfill({ status: 502, json: { error: "unreachable" } });
  });
  await start(app);
  app.on("dialog", (d) => void d.accept());
  await button(app).click();
  await expect(status(app)).toContainText("may still have charged");
  expect(asked).toHaveLength(1);
  hang = true;
  await button(app).click();
  await app.locator("#cancelBtn").click();
  await expect(status(app)).toContainText("Cancelled. DataForSEO may still charge");
});

test("the login is kept for the tab only, and can be removed", async ({ app }) => {
  await start(app);
  await app.locator("#keyPill").click();
  await expect(app.locator("#dataForSeoName")).toHaveValue("me@example.com");
  await expect(app.locator("#dataForSeoInput")).toHaveValue("test-password");
  expect(await app.evaluate(() => localStorage.getItem("kx.dataForSeo"))).toBeNull();
  await app.locator("#dataForSeoClear").click();
  await expect(app.locator("#dataForSeoInput")).toHaveValue("");
  expect(await app.evaluate(() => sessionStorage.getItem("kx.dataForSeo"))).toBeNull();
});

test("the real server refuses a made-up login format without contacting DataForSEO", async ({ request }) => {
  const send = (headers: Record<string, string>) => request.post("/api/keyword-research/difficulty/check", { headers: { "X-Forwarded-For": "192.0.2.60", ...headers }, data: { country: "gb", keywords: ["tea"] } });
  expect((await send({ "Sec-Fetch-Site": "same-origin" })).status()).toBe(401);
  expect((await send({ Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" })).status()).toBe(403);
});
