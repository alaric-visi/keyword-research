# Keyword Research Studio: improvement plan

22 December 2026. This is a plan only: no application code has been changed.

## Summary

The app is in better shape than most at this size. It compiles cleanly under strict TypeScript, never inserts raw HTML, and its proxy only forwards an approved list of requests. Three things hold it back:

1. **It has bugs that mislead the user**, such as reporting a failed search as a success. There are no automated tests to catch them.
2. **`src/main.ts` does too much.** It is 1,142 lines covering state, layout, API keys, search, two results tables and startup.
3. **It collects keywords but doesn't help an SEO decide what to do with them.** There are no projects, clusters, search intent, prioritisation or Google data.

The plan fixes trust first, then structure, then design, then SEO depth.

| Phase | Outcome | Size | Depends on |
|---|---|---|---|
| 0. Safety net | Tests, checks and safe dependencies | Small | – |
| 1. Bugs and security | Results can be trusted; safe to host publicly | Medium | 0 |
| 2. Refactor and minimise | Small modules with no repeated logic | Medium | 0, 1 |
| 3. Redesign | New look based on your reference image | Large | 2 |
| 4. SEO workflow | From a list of keywords to a prioritised plan | Large | 2 (best after 3) |
| 5. Google and SERP data | Search Console, difficulty, SERP-based clusters | Large | 4, your decisions |

### Ground rules

- **Local files only.** No commits and no pushes. Without commits there is no built-in undo, so I will save a dated copy of the source outside the repository before each phase.
- **The app stays online.** Live data sources and the hosted proxy remain central. There will be no offline mode, desktop version or service worker.
- **The wider toolset is considered, not built.** See "Keeping the door open" near the end.

---

## What I found

**Tested** means I reproduced it in the running app or with a command. **Read** means it is clear from the code but I did not trigger it.

### Bugs

| # | Problem | Effect on the user | Where | Evidence |
|---|---|---|---|---|
| B1 | Malformed saved data stops the app starting | No countries load and the tabs don't respond until browser storage is cleared | `src/main.ts:53`, `src/storage.ts:55` | Tested |
| B2 | When both Questions sources fail, the status is a green "0 questions and 0 discussions" | A failure looks like "nobody asks about this" | `src/tabs/questions.ts:78` | Tested |
| B3 | DuckDuckGo gets `gb-en` for the UK, but its code is `uk-en` | UK ideas are wrong: "council" returned "council deutsch" instead of "council tax band checker" | `netlify/lib/keyword-research/suggest-proxy.ts:32` | Tested for the UK; other countries need checking |
| B4 | Negative numbers are exported to CSV as text (`'-12.3`) | Declining keywords can't be sorted or charted in a spreadsheet | `src/ui.ts:66` | Tested |
| B5 | Trends and Questions use only the first keyword, and Ideas only the first three, without saying so | "solar panels, sourdough" shows solar panels only. The Trends placeholder suggests entering several | `src/tabs/trends.ts:210`, `questions.ts:56`, `ideas.ts:169` | Tested on Trends |
| B6 | The API key panel can never be closed (`hidden ? true : true`) | Three key cards permanently fill the left panel | `src/main.ts:252` | Tested |
| B7 | On a phone, the title and the API key button overlap | The header is unreadable | `src/styles.css` | Tested at 375px |
| B8 | On a phone, results start about 1,770px down, and the page doesn't scroll to them | A search appears to do nothing | Layout | Tested at 375px |
| B9 | "Get volumes" sends up to 25 keywords, but the limit without a key is 20 a day | The batch stops part-way. The app counts its own lookups instead of asking seodata.dev, which has a free usage endpoint | `src/tabs/ideas.ts:23` | Read |
| B10 | The age of volume data is stored but never shown or exported | My one live test returned figures cached on 10 November, six weeks earlier | `src/main.ts:554` | Tested |
| B11 | With more than 25 ideas ticked, the first 25 *found* are sent, not the first 25 on screen | The wrong keywords use up the allowance | `src/tabs/ideas.ts:138` | Read |
| B12 | If browser storage is full or blocked, saving fails silently | The research list can disappear on reload | `src/storage.ts:16` | Read |

### Security

| # | Finding | Severity | Notes |
|---|---|---|---|
| S1 | `server.mjs` accepts proxy requests from any website and has no rate limit | **High if you host with `npm start`** | Other sites could use your server for autocomplete and get its IP address blocked. The Netlify version already restricts both |
| S2 | No Content Security Policy, while API keys sit in browser storage | **Medium** | I found no script-injection hole. A policy limits the damage if one ever appears. `server.mjs` sends no security headers at all |
| S3 | Vite 5.4.21 has published advisories, one critical | **High for development only** | The critical one needs the dev server exposed to a network. It does not affect the built site |
| S4 | No time limits on any outgoing request | Medium | A stalled provider leaves the app stuck on "Searching…" with no way to cancel |
| S5 | `npm start` needs `tsx`, which is listed as a development-only package | Medium (reliability) | A normal production install would not start |
| S6 | The static file check compares only the start of the path | Low | It could serve a neighbouring folder such as `dist-private`. None exists today |
| S7 | "Keys stay in your browser" is not quite true for Bing | Low (accuracy) | The Bing key passes through your proxy. The FAQ says so, but the footer doesn't |
| S8 | Unexpected server errors return their internal message | Low | Log the detail and return a generic message |

**Already good, so keep it:** text-only rendering, approved lists of proxy methods, capped input lengths, no key logging, opt-in key storage, and CSV formula-injection protection.

### Code structure

- **One oversized file:** `main.ts` has at least eight responsibilities.
- **Repeated logic:** four copies of the sort toggle, two near-identical tick-box tables, four filter-and-sort tables, two copies of the server-to-proxy adapter, and a second sparkline builder that ignores the existing SVG helper.
- **Repeated content:** each FAQ answer is written twice in `index.html`, once for search engines and once for the About box.
- **Styles:** `styles.css` is 1,986 lines, and 276 of them repeat `#keyword-research-studio`.
- **Leftovers:** comments refer to a Cloudflare Worker that doesn't exist, two old proxy addresses are unused by this app, and a stray `nul` file holds a shell error.

The automated checks found **no unused variables and no dead CSS**, so the savings come from removing repetition, not from deleting unused code. The JavaScript is already small at 54 KB (20 KB compressed). I recommend staying with plain TypeScript, because a framework would make it larger without solving a problem you have.

---

## Phase 0: Safety net

**Status: done, 22 December 2026.**

**Goal:** make later phases safe to carry out.

- Add Vitest, starting with the pure logic: CSV export, keyword parsing, Bing dates, site-query totals, sorting and trend figures.
- Add proxy tests using saved sample responses, so tests never spend your allowance.
- Add one browser test per tab.
- Add a single `npm run check` that runs type checking, linting, tests and the build. Today the build does not check types, although the README says it does.
- Upgrade Vite to a patched version, make `npm start` work in a production install, and delete `nul`.

**Done when:** `npm run check` passes, `npm audit` reports nothing high or critical, and B1–B5 each have a test that fails for the right reason.

## Phase 1: Bugs and security

**Status: done, 22 December 2026.** Two differences from the plan:

- Unreadable records in *saved* data are skipped with a notice. Unreadable records inside a *provider's* reply are skipped without one.
- The older `/api/bing` and `/api/suggest` addresses were kept until Phase 2, which removed them.

**Goal:** the user can believe what the screen says, and the app is safe on the public internet.

- Fix B1–B12. B7 and B8 get simple fixes here and are designed properly in Phase 3.
- Validate saved data and provider responses when they arrive. Bad records are skipped with a notice, never a crash.
- Use one request helper everywhere, with a time limit, a **Cancel** button, and limited retries that respect "try again later" responses.
- Show the real seodata.dev allowance, and warn *before* a batch that would exceed it.
- Give `server.mjs` the same allowed-sites list and rate limit as Netlify, plus correct "not found" responses and a strict file check.
- Add a Content Security Policy and related headers to both hosting options. Host the fonts yourself so no visitor data goes to Google Fonts.
- Correct the wording about where keys go.

**Done when:** all Phase 0 tests pass, a request from an unlisted website is refused, and a simulated outage shows an error on every tab.

## Phase 2: Refactor and minimise

**Status: done, 23 December 2026.** All targets met. Notes:

- Your portfolio site has its own copy of the proxy and doesn't call the old addresses, so they are gone.
- Saved lists are validated entry by entry but don't carry a version number yet. Nothing needs one until the saved format changes, so add it with the first change that does.
- `index.html` is 597 lines. The 300-line limit was applied to code and styles, not to the page's markup.
- `npm start` now needs Node 22.18 or newer, and no installed packages.
- The repetition is gone, but the total barely changed: TypeScript went from 3,595 to 3,610 lines and CSS from 2,036 to 2,076, because of the extra files and their imports. `index.html` lost 170 lines.

**Goal:** the same behaviour from less code, organised so new features have an obvious home.

```
src/
  core/      Pure logic: keywords, scoring, CSV, dates (no page access)
  sources/   One file per data provider, all using the same request helper
  store/     Saved data with version numbers and validation
  ui/        Shared table, chart, status and dialog pieces
  features/  volumes, ideas, trends, questions, my-site
  app.ts     Starts everything
server/      One proxy, with thin adapters for Vite, Node and Netlify
```

Order, one step at a time with tests run between each:

1. Remove leftovers. Before deleting the old `/api/bing` and `/api/suggest` addresses, confirm your portfolio site doesn't call them.
2. Build one shared results table for sorting, filtering, selecting and exporting, and move all four tables onto it.
3. Split `main.ts` by feature.
4. Merge the duplicate server adapters.
5. Generate both FAQ versions from one source.
6. Simplify the CSS with nesting and shared design values, ready for Phase 3.

**Targets:** no source file over 300 lines, `app.ts` under 150, one copy of each piece of repeated logic, and a JavaScript bundle no larger than today's.

## Phase 3: Redesign

**Goal:** the atmosphere of your reference, without making data harder to read.

**Status: finished 23 December 2026.** Volumes was approved first, then Ideas, Trends, Questions and My site were redesigned to match. Differences from the plan:

- The strip on Volumes needs monthly history, which seodata.dev doesn't provide. It shows views of the closest Wikipedia article instead, and says so. Bing keywords use their own weekly figures.
- On phones, the options sit in a folded "Options" section under the search box, not below the results, so they stay easy to find when the results are long.
- The table/split view switch, the draggable divider and the summary cards are gone. The full-width layout and the headline replace them.
- Ideas and Questions have the headline but no strip, because their sources give no figures over time.
- On Trends, the strip replaces the line chart. The seasonality bars now show how far each month is above or below a typical month.
- Source labels on Ideas are now plain, so the strip and seasonality bars stay the only strong colour.
- Questions no longer shows the country menu, because Stack Exchange and Hacker News can't be searched by country.

| In your image | In this app |
|---|---|
| Near-black ground with drifting teal-blue haze | Page background and empty states only. Tables sit on flat, solid surfaces |
| One iridescent strip as the only strong colour | **The signature element:** a "demand strip" across the top of the results, showing the selected keyword's seasonality or trend |
| Thin horizontal line with dots and small readings | The strip's time axis, with start, end and peak labelled |
| Very large, light, lowercase words | The current keyword as the headline, such as "solar panels", with its main figure beside it |
| Small uppercase monospace labels | Column headings, units and data sources |
| Solid white pill and thin outlined pill | One white main action per screen, with everything else outlined |
| Fine arcs, corner dots and crosses | Used sparingly on empty and loading states |

**Layout changes**

- Replace the permanent left panel with a **search bar across the top**, giving results the full width.
- Move API keys into a **settings drawer**. They are set once but currently take up most of the screen on every visit.
- Reword "requires API keys". Ideas, Trends and Questions work without one, but the current banner suggests otherwise.
- On phones, show search, then results, then options.

**Standards:** readable contrast (WCAG 2.2 AA), full keyboard use, correctly labelled tabs, and motion that switches off when the user prefers less. The strip will pair colour with labels, because rainbow colours alone don't show order reliably.

**Replaced on 29 December 2026.** The app now has a light design inspired by ventriloc.ca/en/success: a warm grey page, white cards, near-black buttons and one orange. The dark ground, haze, iridescent strip and monospace labels above are gone. The mark is an asterisk, the "any word" sign in a search, and it turns while a search runs.

I would take the mood from the reference, not its logo, wording or artwork. I'd show you **one finished screen (Volumes) for approval** before restyling the rest.

## Phase 4: SEO workflow

**Goal:** answer "what should I work on next?" using data the app can already reach.

**Status: finished 23 December 2026.** All eleven items and the label change are done. Differences from the plan:

- Topics, intent and the priority score are on a new sixth tab, **Plan**. It uses the seodata.dev keywords; Bing keywords stay on Volumes, because their impressions can't be added to monthly searches.
- Existing saved keywords become the first project, "My keywords". They stay where they were in the browser, so nothing had to be moved.
- Up to three topics can be compared at once. I found no set of four line colours that stayed distinct for colour-blind readers on this background.
- The trend part of the score is measured against Wikipedia as a whole. Live data showed its own traffic fell about 10% in a year, so steady topics would otherwise have looked like declining ones. Some articles have fallen further for reasons unrelated to interest, so treat the trend as a weak signal. It has the smallest default weight.
- Intent is only guessed when the wording gives a clue. Otherwise it says "Unclear" rather than picking one.
- Questions has its country menu back, because Google autocomplete can be searched by country. The unanswered count moved from the headline to the status line.
- On phones the app's name is hidden to make room for the project's name.

**First: highest value**

1. **Projects.** Saved keyword lists per client or site, with tags and notes. Today there is one list per browser.
2. **Bulk input.** Paste or import a CSV, with duplicates removed and lookups queued within the allowance.
3. **Near-duplicate grouping.** My live test returned "static site generator", "static site generation" and "static website generator" with identical figures (480 searches, $7.83). Adding those together would count the same demand three times.
4. **Topic clusters** based on shared words, with a suggested main keyword and total demand for each.
5. **Search intent** (informational, commercial, transactional, navigational), rule-based and editable.
6. **Priority score** from volume, CPC, intent and trend. The formula is visible, the weights are adjustable, and missing data is shown as missing.

**Then: more from existing sources**

7. **My Site opportunities.** Queries ranking 4–20, high impressions with low clicks, and a brand/non-brand filter.
8. **Rising and falling queries.** Bing already returns dates, but the app adds everything into one total and discards them.
9. **Better questions.** Stack Exchange and Hacker News lean heavily towards technical topics. Add the question-style autocomplete results the app already collects, grouped by how, what, why and so on.
10. **Compare topics** on one Trends chart, which also resolves B5 properly.
11. **Content brief export** with cluster, intent, questions and seasonality in one document.

**Clearer labels:** rename "Competition" to **"Ad competition"**. It measures advertisers, not ranking difficulty, and the two are easily confused.

## Phase 5: Google and SERP data

**Goal:** fill the largest gap, which is that the app has no Google performance data or ranking difficulty.

**Status, 23 December 2026: stage 5A (Google Search Console) is built and tested against a pretend Google.** It needs one real connection from you: see [GOOGLE-SETUP.md](GOOGLE-SETUP.md). Ranking difficulty (part of 5C) was added on 29 December 2026 and needs one real check with a DataForSEO account. Accounts (5B) are not approved or built. [PHASE-5-DESIGN.md](PHASE-5-DESIGN.md) splits this phase into three stages, and finds that Search Console can come first without accounts or a database.

| Addition | What it gives | Needs | Recommendation |
|---|---|---|---|
| **Google Search Console** | Real Google queries, pages, clicks and positions. Makes cannibalisation reports possible | Google sign-in with read-only access, and server-side token handling | **Do first.** It is free and the most useful |
| **Live search results provider** | Difficulty estimates, search features, and clusters based on shared ranking pages | A paid account. DataForSEO lists prices from $0.60 per 1,000 searches, or $1.20 with its default quality check, and a $50 minimum payment | Optional, using the customer's own key |
| **Google Trends API** | Actual search interest instead of Wikipedia views | Was a limited alpha when last documented; I found no general release | Apply for access, but don't plan around it |
| **seodata.dev additions** | Its site lists SERP results, backlinks, difficulty and trends as "coming soon" | Nothing yet | Check before paying another provider |

Google tokens must be handled by the server. I first thought that meant user accounts and a database, but the design shows a way to do without them until you want projects saved online.

---

## Keeping the door open for the wider toolset

These cost little now and avoid a rewrite later. None of them builds the integration itself.

- The app starts through one `mount(element, options)` function, so another site can host it.
- All tools can share one keyword record: keyword, country, language, source and date collected.
- Saved data has a version number and its own name prefix.
- Provider code is separate from the screens, so other tools can reuse it.
- Design values live in one file that can become the shared theme.

## Decisions for you

| Decision | My recommendation | Needed by |
|---|---|---|
| Netlify, or your own Node server? | Netlify, since it is already configured. Then S1 matters only locally | Phase 1 |
| Private tool, or open to the public? | Plan for public, because it changes the security and account work | Phase 1 |
| Any budget for search data? | None until Search Console is working | Phase 5 |

---

## Skills used

I used **14 of the 70+**, choosing those that fit a small TypeScript web app. Skills for Kubernetes, Go, Java, message queues and similar don't apply here.

| Skill | What it contributed |
|---|---|
| `skill-catalog` | Choosing the other skills |
| `detect-code-smells` | Oversized file, repeated logic, leftovers |
| `refactoring-decision-matrix` | The order of steps in Phase 2, and tests before refactoring |
| `architectural-patterns` | The Phase 2 folder structure |
| `typescript-review-patterns` | Unchecked saved data (B1) and unchecked provider responses |
| `state-management-patterns` | Splitting up shared state; projects |
| `security-patterns-code-review` | S1–S3 and S6–S8 |
| `api-rate-limiting-throttling` | S1, allowance handling (B9) and retries |
| `error-handling-patterns` | B2, B12, S4 and the shared request helper |
| `data-validation-schema-patterns` | Validating data as it arrives |
| `caching-strategies` | Showing the age of data (B10) |
| `performance-anti-patterns` | Confirming that speed is not a current problem |
| `testing-patterns` | Phase 0, and the tests for each phase |
| `review-accuracy-calibration` | Separating tested from untested findings. It led me to drop one suspected bug, garbled accents from Google, which testing disproved |

**Planned for later phases:** `refactor-composing-methods`, `refactor-moving-features`, `refactor-organizing-data` and `simplify` (Phase 2); `dataviz` (Phase 3); `auth-authz-patterns`, `multi-tenancy-patterns` and `engineering:system-design` (Phase 5); `code-review` after every phase.

## Sources

- [seodata.dev API notes](https://seodata.dev/llms.txt): limits, usage endpoint and planned features
- [Search Console query reference](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)
- [Google Trends API alpha](https://developers.google.com/search/apis/trends)
- [DataForSEO SERP pricing](https://dataforseo.com/apis/serp-api/pricing) and a [third-party cost breakdown](https://apiserpent.com/blog/dataforseo-pricing-explained)
- [Critical Vite advisory](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)
