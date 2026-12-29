import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openTab, saveBingKey, search, startWith, test } from "./fixtures";

const row = (keyword: string, volume: number, cpc: number, competition: number | null, more: object = {}) => ({
  id: `us:${keyword}`, keyword, country: "us", volume, cpc, competition, overlap: null, source: "similar", parents: ["bravo"], expanded: false, cachedAt: "2026-11-10T00:00:00Z", ...more,
});
const ROWS = [
  row("bravo", 200, 5, 0.9, { source: "seed", parents: [], expanded: true }),
  row("alpha", 1500, 1, null),
  row("delta", 200, 9, 0.1),
  row("charlie", 50, 3, null, { id: "gb:charlie", country: "gb" }),
];
const weeks = (from: number, step: number) =>
  Array.from({ length: 8 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 5 + i * 7)).toISOString().slice(0, 10), impressions: from + i * step, broadImpressions: 1000 }));
const bingRow = (keyword: string, w: object[]) => ({ id: `us:${keyword}`, keyword, country: "us", language: "en-US", weeks: w, fetchedAt: "2026-12-01T00:00:00Z" });
const BING_ROWS = [bingRow("rising", weeks(100, 10)), bingRow("empty", []), bingRow("falling", weeks(300, -20))];

const texts = (app: Page, section: string, column: number) => app.locator(`${section} tbody tr td:nth-child(${column})`).allInnerTexts();
const names = (app: Page, section: string, column = 1) => app.locator(`${section} tbody tr td:nth-child(${column}) .kw`).allInnerTexts();
const sortBy = (app: Page, section: string, header: string) => app.locator(`${section} th`, { hasText: header }).click();

async function csv(app: Page, button: string): Promise<string[]> {
  const [download] = await Promise.all([app.waitForEvent("download"), app.locator(button).click()]);
  return readFileSync(await download.path(), "utf8").replace("\uFEFF", "").split("\n");
}

test.describe("Volumes table", () => {
  const table = "#resultsSection";
  test.beforeEach(async ({ app }) => {
    await startWith(app, { "kx.rows": ROWS });
    await expect(app.locator("#rowCount")).toHaveText("4 keywords");
  });

  test("sorts by each column, with unknown competition always last", async ({ app }) => {
    expect(await names(app, table)).toEqual(["alpha", "bravo", "delta", "charlie"]);
    await sortBy(app, table, "Keyword");
    expect(await names(app, table)).toEqual(["alpha", "bravo", "charlie", "delta"]);
    await expect(app.locator(`${table} th.sorted`)).toHaveAttribute("aria-sort", "ascending");
    await sortBy(app, table, "Competition");
    expect(await names(app, table)).toEqual(["bravo", "delta", "alpha", "charlie"]);
    await sortBy(app, table, "Competition");
    expect(await names(app, table)).toEqual(["delta", "bravo", "alpha", "charlie"]);
    await sortBy(app, table, "Found from");
    expect(await names(app, table)).toEqual(["bravo", "alpha", "delta", "charlie"]);
    await app.locator(`${table} th`, { hasText: "CPC" }).focus();
    await app.keyboard.press("Enter");
    expect(await names(app, table)).toEqual(["delta", "bravo", "charlie", "alpha"]);
  });

  test("filters by text, volume and origin", async ({ app }) => {
    await app.locator("#filter").fill("AL");
    expect(await names(app, table)).toEqual(["alpha"]);
    await expect(app.locator("#rowCount")).toHaveText("1 of 4 keywords");
    await app.locator("#filter").fill("zzz");
    await expect(app.locator(`${table} tbody`)).toHaveText("No keywords match these filters.");
    await app.locator("#filter").fill("");
    await app.locator("#minVolume").fill("100");
    expect(await names(app, table)).toEqual(["alpha", "bravo", "delta"]);
    await app.getByRole("button", { name: "Yours", exact: true }).click();
    expect(await names(app, table)).toEqual(["bravo"]);
  });

  test("shows each figure, and the country only when there are several", async ({ app }) => {
    const cells = await app.locator(`${table} tbody tr`, { hasText: "bravo" }).first().locator("td").allInnerTexts();
    expect(cells.slice(1, 6)).toEqual(["1,500", "$1.00", "—", "bravo", "Nov 10, 2026"]);
    await expect(app.locator(`${table} .cc`)).toHaveCount(4);
    await app.getByRole("button", { name: "Remove charlie" }).click();
    await expect(app.locator(`${table} .cc`)).toHaveCount(0);
    await expect(app.locator("#rowCount")).toHaveText("3 keywords");
    await app.reload();
    expect(await names(app, table)).toEqual(["alpha", "bravo", "delta"]);
  });

  test("Look up fetches a related keyword's own figures", async ({ app }) => {
    await app.locator(`${table} tbody tr`, { hasText: "alpha" }).getByRole("button", { name: "Look up" }).click();
    await expect(app.locator("#status")).toContainText("Looked up 1 keyword.");
    await expect(app.locator(`${table} tbody`)).toContainText("best alpha");
  });

  test("exports what's on screen, and clears on request", async ({ app }) => {
    await app.locator("#minVolume").fill("200");
    expect(await csv(app, "#exportBtn")).toEqual([
      "keyword,country,volume,cpc,ad_competition,source,related_to,overlap,data_date,tags,note",
      "alpha,us,1500,1,,related,bravo,,2026-11-10,,",
      "bravo,us,200,5,0.9,yours,,,2026-11-10,,",
      "delta,us,200,9,0.1,related,bravo,,2026-11-10,,",
    ]);
    app.on("dialog", (d) => void d.accept());
    await app.locator("#clearBtn").click();
    await expect(app.locator("#empty")).toBeVisible();
  });
});


test.describe("Bing table", () => {
  const table = "#bingSection";
  test.beforeEach(async ({ app }) => {
    await startWith(app, { "kx.bingRows": BING_ROWS, "kx.source": "bing" });
    await expect(app.locator("#bingRowCount")).toHaveText("3 keywords");
  });

  test("works out averages and change, and sorts them", async ({ app }) => {
    expect(await names(app, table)).toEqual(["falling", "rising", "empty"]);
    expect(await texts(app, table, 2)).toEqual(["230", "135", "—"]);
    expect(await texts(app, table, 5)).toEqual(["-30%", "+35%", "—"]);
    await sortBy(app, table, "4-week change");
    expect(await names(app, table)).toEqual(["rising", "falling", "empty"]);
    await sortBy(app, table, "4-week change");
    expect(await names(app, table)).toEqual(["falling", "rising", "empty"]);
    await expect(app.locator(`${table} .spark`)).toHaveCount(2);
  });

  test("filters, removes and exports", async ({ app }) => {
    await app.locator("#bingFilter").fill("ing");
    await expect(app.locator("#bingRowCount")).toHaveText("2 of 3 keywords");
    expect(await csv(app, "#bingExportBtn")).toEqual([
      "keyword,country,language,weeks,avg_weekly_impressions,avg_weekly_broad_impressions,latest_week_impressions,change_4w_pct",
      "falling,us,en-US,8,230,1000,160,-29.6",
      "rising,us,en-US,8,135,1000,170,34.8",
    ]);
    expect(await csv(app, "#bingExportWeeksBtn")).toHaveLength(17);
    await app.getByRole("button", { name: "Remove rising" }).click();
    await expect(app.locator("#bingRowCount")).toHaveText("1 of 2 keywords");
  });

  test("a search asks for a key, then adds rows", async ({ app }) => {
    await search(app, "solar panels");
    await expect(app.locator("#status")).toContainText("Add your Bing Webmaster Tools API key first");
    await expect(app.locator("#bingKeyInput")).toBeFocused();
    await saveBingKey(app);
    await search(app, "solar panels");
    await expect(app.locator("#status")).toHaveText("Got Bing data for 1 keyword.");
    expect(await names(app, table)).toContain("solar panels");
  });
});

test.describe("Ideas table", () => {
  const table = "#ideasResults";
  test.beforeEach(async ({ app }) => {
    await saveBingKey(app);
    await openTab(app, "Ideas");
    await search(app, "zebra");
    await expect(app.locator("#status")).toContainText("Found");
  });

  test("ticks, sorts and sends ideas in the order shown", async ({ app }) => {
    const all = app.locator(`${table} thead input`);
    await sortBy(app, table, "Idea");
    await app.locator("#ideasFilter").fill("zebra o");
    const shown = await names(app, table, 2);
    expect(shown).toEqual([...shown].sort((a, b) => a.localeCompare(b)));
    await app.locator("#ideasFilter").fill("related term");
    await expect(app.locator(`${table} tbody tr`)).toContainText(["900"]);
    await app.locator(`${table} tbody input`).check();
    await expect(all).toBeChecked();
    await app.locator("#ideasFilter").fill("");
    expect(await all.evaluate((el: HTMLInputElement) => el.indeterminate)).toBe(true);
    await expect(app.locator("#ideasSend")).toHaveText("Get volumes (1)");
    await app.locator("#ideasSend").click();
    await expect(app.getByRole("tab", { name: "Volumes" })).toHaveAttribute("aria-selected", "true");
    await expect(app.locator("#status")).toContainText("Looked up 1 keyword.");
    await expect(app.locator("#resultsSection tbody")).toContainText("related term");
  });

  test("select all covers only what the filter shows", async ({ app }) => {
    const total = await app.locator(`${table} tbody tr`).count();
    await expect(app.locator("#ideasCount")).toHaveText(`${total} ideas`);
    await app.locator("#ideasFilter").fill("how zebra");
    const some = await app.locator(`${table} tbody tr`).count();
    await app.locator(`${table} thead input`).check();
    await app.locator("#ideasFilter").fill("");
    await expect(app.locator(`${table} tbody input:checked`)).toHaveCount(some);
    await app.locator(`${table} thead input`).check();
    await expect(app.locator("#ideasSend")).toHaveText(`Get volumes (${Math.min(total, 25)})`);
    expect((await csv(app, "#ideasExport")).length).toBe(total + 1);
  });
});

test("My site: sorts best position first, and sends ticked searches", async ({ app }) => {
  const day = "/Date(1764547200000)/";
  await app.route("**/bing/GetQueryStats*", (r) =>
    r.fulfill({ json: { d: [
      { Query: "far", Date: day, Impressions: 500, Clicks: 1, AvgImpressionPosition: 40 },
      { Query: "near", Date: day, Impressions: 10, Clicks: 5, AvgImpressionPosition: 2 },
      { Query: "near", Date: day, Impressions: 30, Clicks: 5, AvgImpressionPosition: 6 },
    ] } }));
  await saveBingKey(app);
  await openTab(app, "My site");
  await expect(app.locator("#siteQueries")).toBeDisabled();
  await app.locator("#siteLoad").click();
  await app.locator("#siteQueries").click();
  await expect(app.locator("#status")).toHaveText("2 searches found.");
  expect(await names(app, "#siteResults", 2)).toEqual(["far", "near"]);
  await sortBy(app, "#siteResults", "Avg position");
  expect(await names(app, "#siteResults", 2)).toEqual(["near", "far"]);
  expect(await texts(app, "#siteResults", 6)).toEqual(["5.0", "40.0"]);
  expect(await csv(app, "#siteExport")).toEqual([
    "site,search,impressions,clicks,ctr_pct,avg_position,change_pct", "https://example.com/,near,40,10,25,5,", "https://example.com/,far,500,1,0.2,40,",
  ]);
  await app.getByRole("checkbox", { name: "Select near" }).check();
  await app.locator("#siteSend").click();
  await expect(app.locator("#resultsSection tbody")).toContainText("near");
});
