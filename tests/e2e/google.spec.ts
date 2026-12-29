import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openTab, test } from "./fixtures";

/** A new visitor: each has a request limit of their own, as they would on a real server. */
let visitors = 0;
test.beforeEach(({ page }, { workerIndex, retry }) =>
  page.route("**/api/keyword-research/google/**", (r) =>
    r.continue({ headers: { ...r.request().headers(), "x-forwarded-for": `10.${workerIndex % 250}.${retry}.${visitors % 250}` } })).then(() => void visitors++),
);

async function goToGoogle(app: Page): Promise<void> {
  await openTab(app, "My site");
  await app.locator("#siteSourceSeg").getByText("Google").click();
  await app.getByRole("link", { name: "Connect Google" }).click();
  await expect(app.getByRole("heading", { name: "Pretend Google" })).toBeVisible();
}

async function connect(app: Page, choose = "Allow"): Promise<void> {
  await goToGoogle(app);
  await app.getByRole("link", { name: choose, exact: true }).click();
}

const status = (app: Page) => app.locator("#status");

async function show(app: Page, { site = "https://example.com/", report = "Searches" } = {}): Promise<void> {
  await app.locator("#googleSite").selectOption(site);
  await app.locator("#googleReport").selectOption(report);
  await app.locator("#googleShow").click();
}

const names = (app: Page, section: string) => app.locator(`${section} tbody .kw`).allInnerTexts();

test("connects, shows searches against the period before, and disconnects", async ({ app }) => {
  await connect(app);
  await expect(status(app)).toHaveText("Connected to Google Search Console. Choose a site to see its searches.");
  expect(new URL(app.url()).search).toBe("");
  await expect(app.locator("#googleEmail")).toHaveText("owner@example.com");
  await expect(app.locator("#googleSite option")).toHaveCount(8); // Not the unverified one.
  await expect(app.locator("#googleSite")).toContainText("big.example (whole domain)");

  await show(app);
  await expect(status(app)).toHaveText("5 searches found.");
  expect(await names(app, "#siteResults")).toEqual(["blue widgets", "widget repair", "widget sizes", "example shop", "widget hire"]);
  // The headline is Google's own total, which includes searches it keeps private.
  await expect(app.locator("#siteHeadline dl")).toContainText("Clicks140");
  await expect(app.locator("#siteNote")).toHaveText("Google keeps rare searches private. The ones below make up 89% of the clicks.");
  await expect(app.locator("#siteStrip")).toContainText("Google's final figures arrive two or three days late.");
  await expect(app.locator("#siteChangeAbout")).toContainText("Change compares impressions in the 28 days shown with the 28 before. A search at -100% has gone from Google's list.");
  await app.getByRole("button", { name: "Rising (2)" }).click();
  expect(await names(app, "#siteResults")).toEqual(["blue widgets", "widget sizes"]);

  await app.getByRole("button", { name: "Falling (2)" }).click();
  await app.locator("#siteResults th", { hasText: "Avg position" }).click();
  expect(await names(app, "#siteResults")).toEqual(["widget repair", "widget hire"]); // The one that has gone has no position, so it's last.
  await app.getByRole("button", { name: "Disconnect" }).click();
  await expect(status(app)).toHaveText("Disconnected from Google, and access cancelled.");
  await expect(app.locator("#siteResults")).toBeHidden();
  await expect(app.getByRole("link", { name: "Connect Google" })).toBeVisible();
  await app.reload();
  await expect(app.getByRole("link", { name: "Connect Google" })).toBeVisible();
});

test("the page and its scripts never see a token", async ({ app, context }) => {
  const replies: string[] = [];
  app.on("response", (res) => {
    if (res.url().includes("/api/keyword-research/google/")) res.text().then((t) => replies.push(t), () => {});
  });
  await connect(app);
  await show(app);
  await expect(status(app)).toHaveText("5 searches found.");
  expect(await app.evaluate(() => document.cookie + JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).not.toMatch(/kx-google|refresh-|access-|owner@/);
  expect(replies.length).toBeGreaterThan(3);
  expect(replies.join()).not.toMatch(/refresh-\d|access-\d/);
  const cookies = await context.cookies();
  expect(cookies.map((c) => [c.name, c.httpOnly, c.sameSite])).toEqual([["kx-google", true, "Strict"]]);
  expect(decodeURIComponent(cookies[0].value)).not.toMatch(/refresh|owner/);
});

for (const [choice, message] of [
  ["Cancel", "Search Console access wasn't granted, so nothing was connected."],
  ["Allow, but untick Search Console", "Search Console access wasn't granted, so nothing was connected."],
  ["Allow as someone else", "That Google account isn't on this site's list of people who can connect."],
]) {
  test(`explains what happened after "${choice}"`, async ({ app, context }) => {
    await connect(app, choice);
    await expect(status(app)).toContainText(message);
    await expect(app.getByRole("link", { name: "Connect Google" })).toBeVisible();
    expect(await context.cookies()).toEqual([]);
  });
}

test("an old sign-in link can't be used again", async ({ app, context }) => {
  await goToGoogle(app);
  const link = await app.getByRole("link", { name: "Allow", exact: true }).getAttribute("href");
  await context.clearCookies();
  await app.goto(link!);
  await expect(status(app)).toHaveText("That sign-in took too long or was already used. Connect again.");
});

test("pages lead to their searches", async ({ app }) => {
  await connect(app);
  await show(app, { report: "Pages" });
  await expect(status(app)).toHaveText("3 pages found.");
  expect(await names(app, "#sitePages")).toEqual(["example.com", "example.com/widgets", "example.com/blog/blue-widgets"]);
  await expect(app.locator("#sitePages tbody tr").last()).toContainText("-50%");
  await app.locator("#googleSite").selectOption("https://quiet.example/"); // Not the site in the table.
  await app.getByRole("button", { name: "example.com/widgets" }).click();
  await expect(app.locator("#siteHeadline h2")).toHaveText("example.com/widgets");
  await expect(app.locator("#googlePage")).toHaveValue("https://example.com/widgets");
  await expect(app.locator("#siteResults")).toBeVisible();
  await expect(app.locator("#sitePages")).toBeHidden();
});

test("competing pages leaves out the brand and links to parts of a page", async ({ app }) => {
  await connect(app);
  await show(app, { report: "Competing pages" });
  await expect(status(app)).toHaveText("2 searches have competing pages.");
  await expect(app.locator("#competingCount")).toHaveText("1 of 2 searches");
  expect(await names(app, "#siteCompeting")).toEqual(["blue widgets"]);
  await expect(app.locator("#siteCompeting tbody li")).toHaveText([/^60%example\.com\/widgets/, /^38%example\.com\/blog\/blue-widgets/]);
  await app.getByLabel("Brand searches").last().selectOption("Brand and non-brand");
  expect(await names(app, "#siteCompeting")).toEqual(["blue widgets", "example shop"]);
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator("#competingExport").click()]);
  const lines = readFileSync(await download.path(), "utf8").trim().split(/\r?\n/);
  expect(lines[0].replace(/^\uFEFF/, "")).toBe("search,search_impressions,page,share_pct,impressions,clicks,avg_position");
  expect(lines).toHaveLength(5);
});

test("a big site loads more searches and keeps the ticks", async ({ app }) => {
  await connect(app);
  await show(app, { site: "sc-domain:big.example" });
  await expect(status(app)).toHaveText("5,000 searches found.");
  await expect(app.locator("#siteNote")).toHaveText("These are the 5,000 searches with the most clicks. There are more.");
  const rows = app.locator("#siteResults tbody tr .kw");
  await expect(rows).toHaveCount(500);
  await app.getByRole("button", { name: "Show 500 more of 4,500" }).click();
  await expect(rows).toHaveCount(1000);
  await expect(app.getByRole("checkbox", { name: "Select search number 501", exact: true })).toBeFocused();
  await app.getByRole("checkbox", { name: "Select search number 1", exact: true }).check();
  await app.getByRole("button", { name: /^Within reach/ }).click();
  await app.getByRole("button", { name: "Load more" }).click();
  await expect(status(app)).toHaveText("6,200 searches found.");
  await expect(app.locator("#siteMore")).toBeHidden();
  await expect(app.getByRole("button", { name: /^Within reach/ })).toHaveAttribute("aria-pressed", "true");
  await expect(app.locator("#siteSend")).toHaveText("Get volumes (1)");
});

test("says so when there is nothing to compare or to show", async ({ app }) => {
  await connect(app);
  await show(app, { site: "https://new.example/" });
  await expect(status(app)).toHaveText("4 searches found.");
  await expect(app.getByRole("button", { name: /^Rising/ })).toBeDisabled();
  await expect(app.locator("#siteChangeAbout")).toHaveText("There aren't enough earlier figures to show how things have changed.");
  await show(app, { site: "https://quiet.example/" });
  await expect(status(app)).toHaveText("Google has no figures for this site in these dates.");
  await app.locator("#googleSite").selectOption("https://example.com/");
  await app.locator("#googlePage").fill("https://example.com/missing");
  await app.locator("#googleShow").click();
  await expect(status(app)).toContainText("Google has no figures for that page");
});

test("explains each problem, and keeps the last report on screen", async ({ app }) => {
  await connect(app);
  await show(app);
  await expect(status(app)).toHaveText("5 searches found.");
  for (const [site, message] of [
    ["https://limit.example/", "Google's limit for this site was reached. Try again in about 15 minutes."],
    ["https://removed.example/", "This Google account can't see that site in Search Console. Check that it still has access."],
    ["https://down.example/", "Google Search Console couldn't answer. Try again in a moment."],
    ["https://ended.example/", "Google ended the connection. Connect again to carry on."],
  ]) {
    await show(app, { site });
    await expect(status(app)).toHaveText(message);
    await expect(app.locator("#siteResults")).toBeVisible();
  }
  await expect(app.getByRole("link", { name: "Connect Google" })).toBeVisible();
});

test("ticking Google searches says where they would be sent", async ({ app }) => {
  await connect(app);
  await show(app);
  await expect(app.locator("#siteShareNote")).toBeHidden();
  await app.getByRole("checkbox", { name: "Select blue widgets" }).check();
  await expect(app.locator("#siteShareNote")).toContainText("seodata.dev, a separate service");
  await app.locator("#siteSourceSeg").getByText("Bing").click();
  await expect(app.locator("#siteOverview")).toBeHidden();
  await app.locator("#siteSourceSeg").getByText("Google").click();
  await expect(app.locator("#siteResults")).toBeVisible(); // Kept while the visitor was away.
});

test("the plan can use Google positions, without saving them", async ({ app }) => {
  await connect(app);
  await show(app);
  await app.getByRole("checkbox", { name: "Select blue widgets" }).check();
  await app.getByRole("checkbox", { name: "Select example shop" }).check();
  await app.locator("#siteAdd").click();
  await openTab(app, "Plan");
  await expect(app.locator("#planPositions")).toContainText("Google positions are for example.com");
  const widgets = app.locator("#planTopics .topic", { hasText: "blue widgets" });
  await widgets.locator("summary").click();
  await expect(widgets.getByRole("columnheader", { name: "Google position" })).toBeVisible();
  await expect(widgets.locator("tbody")).toContainText("7.4");
  await app.getByText("How the priority score works").click();
  await expect(app.getByLabel("Google position")).toHaveValue("0");
  expect(await app.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/7\.4|owner@/);
  await app.reload();
  await expect(app.locator("#planPositions")).toBeHidden();
});

test("a brief failure can be tried again", async ({ app }) => {
  await connect(app);
  const down = (name: string) => app.route(`**/google/${name}`, (r) => r.fulfill({ status: 502, json: { error: "unreachable" } }));
  await down("sites");
  await app.reload();
  await expect(status(app)).toHaveText("Google Search Console couldn't answer. Try again in a moment.");
  await app.unroute("**/google/sites");
  await app.getByRole("button", { name: "Load my sites" }).last().click();
  await expect(app.locator("#googleSite option")).toHaveCount(8);
  await expect(app.locator("#googleShow")).toHaveText("Show report");

  await down("status");
  await app.reload();
  await expect(status(app)).toHaveText("Google Search Console couldn't answer. Try again in a moment.");
  await expect(app.locator("#siteLoad")).toBeVisible(); // Bing still works.
  await app.unroute("**/google/status");
  await openTab(app, "Plan");
  await openTab(app, "My site");
  await expect(app.locator("#googleEmail")).toHaveText("owner@example.com");
});

test("positions stay with the project that was open", async ({ app }) => {
  await connect(app);
  await show(app, { site: "sc-domain:big.example" });
  await expect(status(app)).toHaveText("5,000 searches found.");
  await app.locator("#projectPill, #projectBtn").first().click();
  await app.locator("#projectPanel").getByRole("button", { name: /new project|start/i }).first().click();
  await app.keyboard.press("Escape");
  await app.getByRole("button", { name: "Load more" }).click();
  await expect(status(app)).toHaveText("6,200 searches found.");
  await openTab(app, "Plan");
  await expect(app.locator("#planPositions")).toBeEmpty();
});

test("without Google's settings, only Bing is offered", async ({ app }) => {
  await app.route("**/google/status", (r) => r.fulfill({ json: { available: false } }));
  await openTab(app, "My site");
  await expect(app.locator("#siteLoad")).toBeVisible();
  await expect(app.locator("#siteSourceRow")).toBeHidden();
});

for (const width of [320, 1440]) {
  test(`every Google screen fits at ${width} pixels wide`, async ({ app }, info) => {
    await app.setViewportSize({ width, height: 900 });
    const fits = async (name: string) => {
      expect(await app.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
      await app.screenshot({ path: info.outputPath(`${name}-${width}.png`), fullPage: true });
    };
    await openTab(app, "My site");
    await app.locator("#siteSourceSeg").getByText("Google").click();
    await fits("offer");
    await app.getByRole("link", { name: "Connect Google" }).click();
    await app.getByRole("link", { name: "Allow", exact: true }).click();
    for (const report of ["Searches", "Pages", "Competing pages"]) {
      await show(app, { report });
      await expect(status(app)).toContainText(/found|competing/);
      await fits(report);
    }
  });
}
