import { test as base, type Page, type Route } from "@playwright/test";

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" }, body: JSON.stringify(body) });

const months = Array.from({ length: 36 }, (_, i) => {
  const d = new Date(Date.UTC(2023, i, 1));
  return { timestamp: `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}0100`, views: 1000 + i * 10 };
});

/** Fakes every provider. Anything not listed here is blocked, so a test can never reach the internet. */
export async function fakeProviders(page: Page): Promise<void> {
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  await page.route("https://api.seodata.dev/v1/keyword?*", (r) => {
    const q = new URL(r.request().url()).searchParams;
    return json(r, {
      keyword: q.get("q"), volume: 480, cpc: 7.83, competition: 0.12, country: q.get("country"), cached: true, cached_at: "2026-11-10T01:43:11.271Z",
      similar: [{ keyword: `best ${q.get("q")}`, volume: 70, cpc: 3.12, overlap: 20 }],
    });
  });
  await page.route("https://api.seodata.dev/v1/account", (r) => json(r, { error: "unauthorized" }, 401));
  await page.route("**/api/keyword-research/suggest/**", (r) => {
    const q = new URL(r.request().url()).searchParams.get("q");
    return json(r, { suggestions: [`${q} one`, `${q} two`] });
  });
  await page.route("**/api/keyword-research/bing/GetUserSites*", (r) => json(r, { d: [{ Url: "https://example.com/", IsVerified: true }] }));
  await page.route("**/api/keyword-research/bing/GetQueryStats*", (r) =>
    json(r, { d: [{ Query: "widgets", Date: "/Date(1764547200000)/", Impressions: 100, Clicks: 5, AvgImpressionPosition: 8, AvgClickPosition: 3 }] }));
  await page.route("**/api/keyword-research/bing/GetKeywordStats*", (r) => {
    const Query = new URL(r.request().url()).searchParams.get("q");
    const d = Array.from({ length: 10 }, (_, i) => ({ Query, Date: `/Date(${Date.UTC(2026, 8, 7 + i * 7)})/`, Impressions: 100 + i * 10, BroadImpressions: 1000 + i }));
    return json(r, { d });
  });
  await page.route("**/api/keyword-research/bing/GetRelatedKeywords*", (r) => json(r, { d: [{ Query: "related term", Impressions: 900, BroadImpressions: 1200 }] }));
  await page.route("https://api.datamuse.com/**", (r) => json(r, []));
  await page.route("https://*.wikipedia.org/**", (r) => {
    const q = new URL(r.request().url()).searchParams.get("srsearch");
    return json(r, { query: { search: [{ title: `${q} article`, snippet: "" }] } });
  });
  await page.route("https://wikimedia.org/**", (r) => json(r, { items: months }));
  // Wikipedia as a whole: down 20% in the last year.
  await page.route("https://wikimedia.org/**/aggregate/**", (r) => json(r, { items: months.map((m, i) => ({ ...m, views: i < 24 ? 1000 : 800 })) }));
  await page.route("https://api.stackexchange.com/**", (r) =>
    json(r, { quota_remaining: 299, items: [{ title: "How do I?", link: "https://webmasters.stackexchange.com/q/1", score: -2, answer_count: 0, view_count: 10, is_answered: false, tags: ["seo"], creation_date: 1700000000 }] }));
  await page.route("https://hn.algolia.com/**", (r) =>
    json(r, { hits: [{ title: "Ask HN: Why?", url: null, points: 3, num_comments: 4, objectID: "1", created_at: "2025-01-01T00:00:00Z" }] }));
}

export const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    await fakeProviders(page);
    await page.goto("/");
    await use(page);
  },
});

export { expect } from "@playwright/test";

export const openTab = (page: Page, name: string) => page.getByRole("tab", { name }).click();

export async function search(page: Page, text: string): Promise<void> {
  await page.locator("#q").fill(text);
  await page.locator("#searchBtn").click();
}

/** Opens the drawer for API keys, unless it's open already. */
export async function openKeys(page: Page): Promise<void> {
  if (!(await page.locator("#keyPanel").isVisible())) await page.locator("#keyPill").click();
}

/** Saves a Bing key through the form, as a visitor would. */
export async function saveBingKey(page: Page): Promise<void> {
  await openKeys(page);
  await page.locator("#bingKeyInput").fill("test-key");
  await page.locator("#bingKeyForm button[type=submit]").click();
  await page.locator("#keyPanelClose").click();
}

/** Puts saved lists in browser storage and reloads, so the app starts with them. */
export async function startWith(page: Page, saved: Record<string, unknown>): Promise<void> {
  await page.evaluate((items) => {
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
  }, saved);
  await page.reload();
}
