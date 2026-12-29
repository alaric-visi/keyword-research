import { expect, openKeys, openTab, saveBingKey, test } from "./fixtures";

test("each tab shows only its own controls, and is remembered", async ({ app }) => {
  const controls = { Volumes: "#sourceSeg", Ideas: "#ideasOptionsCard", Questions: "#questionsOptionsCard", "My site": "#mysiteOptionsCard" };
  for (const tab of ["Volumes", "Ideas", "Trends", "Questions", "My site", "Plan"]) {
    await openTab(app, tab);
    for (const [owner, id] of Object.entries(controls)) await expect(app.locator(id)).toBeVisible({ visible: owner === tab });
    await expect(app.locator("#searchForm")).toBeVisible({ visible: tab !== "My site" && tab !== "Plan" });
  }
  await app.reload();
  await expect(app.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
});

test("tabs and data sources can be changed with the arrow keys", async ({ app }) => {
  await app.getByRole("tab", { name: "Volumes" }).focus();
  await app.keyboard.press("ArrowRight");
  await expect(app.getByRole("tab", { name: "Ideas" })).toBeFocused();
  await expect(app.getByRole("tabpanel", { name: "Ideas" })).toBeVisible();
  await app.keyboard.press("End");
  await expect(app.getByRole("tab", { name: "Plan" })).toHaveAttribute("aria-selected", "true");
  await app.keyboard.press("ArrowRight");
  await expect(app.getByRole("tab", { name: "Volumes" })).toBeFocused();
  await app.getByRole("radio", { name: "seodata.dev" }).focus();
  await app.keyboard.press("ArrowRight");
  await expect(app.getByRole("radio", { name: /Bing/ })).toBeChecked();
});

test("the About box opens, answers questions and closes", async ({ app }) => {
  await app.locator("#btn-about").click();
  const about = app.locator("#about-dialog");
  await about.getByText("Is it free?").click();
  await expect(about.getByText("Every other data source has a free tier.")).toBeVisible();
  await about.getByRole("button", { name: "Close" }).click();
  await expect(about).toBeHidden();
  await app.goto("about:blank");
  await app.goto("/#about-keyword-research");
  await expect(about).toBeVisible();
});

test("key status follows both keys", async ({ app }) => {
  await expect(app.locator("#keyPillText")).toHaveText("none saved");
  await saveBingKey(app);
  await expect(app.locator("#keyPillText")).toHaveText("none saved");
  await openTab(app, "My site");
  await expect(app.locator("#keyPillText")).toContainText("Bing ••••");
  await openKeys(app);
  await expect(app.locator("#bingKeyBadge")).toContainText("Saved");
  await app.locator("#bingKeyClear").click();
  await expect(app.locator("#bingKeyBadge")).toHaveText("Needed for Bing");
  await expect(app.locator("#keyPillText")).toHaveText("Bing key needed");
});

test("signing up for a key by email saves it", async ({ app }) => {
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
  await app.route(/v1\/register/, (r) => r.fulfill({ headers, json: {} }));
  await app.route(/v1\/verify/, (r) => r.fulfill({ headers, json: { key: "sd_live_abcdefghijkl" } }));
  await openKeys(app);
  await app.locator("#signupEmail").fill("someone@example.com");
  await app.getByRole("button", { name: "Send code" }).click();
  await app.locator("#signupCode").fill("123456");
  await app.getByRole("button", { name: "Get key" }).click();
  await expect(app.locator("#signupMsg")).toContainText("Your key has been saved");
  await expect(app.locator("#keyInput")).toHaveValue("sd_live_abcdefghijkl");
});

test("samples and the country choice fill in the form", async ({ app }) => {
  await app.locator("#samples-select").selectOption({ label: "Artisan Baking" });
  await expect(app.locator("#q")).toHaveValue(/sourdough/);
  await app.locator("#country").selectOption("gb");
  await app.reload();
  await expect(app.locator("#country")).toHaveValue("gb");
});
