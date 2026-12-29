# Feature guide

What each part of Keyword Research Studio does, and how it handles keys and data. For setup and code layout, see the [README](../README.md).

## Projects and Importing

- **Projects**: each has its own keyword lists, notes and scoring weights, saved in the browser. The project button at the top opens, starts, renames and deletes them. The app can be open in several browser tabs: each one takes in what the others save. Keywords saved before projects existed become the first project, "My keywords".
- **Import a list**: paste keywords or open a CSV (up to 2,000 at a time). It recognises common column names for volume, CPC, ad competition, intent, tags, notes and country, removes repeats, and leaves out what it can't use safely, such as volume ranges and costs that aren't in US dollars. It says so when it does.
- **Back up and restore**: saves one project or all of them to a file, with keywords, figures, tags, notes and scoring but no API keys. Restoring adds projects beside those already there and never replaces one. Everything in the file is checked, because it may come from someone else.
- **Waiting keywords**: imported keywords with no volume are saved first and looked up when you choose, as many at a time as your allowance covers (50 at most). One already filled in from another keyword's related results doesn't use a lookup.

## Research Modes

1. **Volumes (`seodata.dev` & `Bing Webmaster Tools`)**
   - **`seodata.dev`**: Monthly search volume, CPC, ad competition and automatically discovered related keywords across 50+ countries. Includes inline email verification to claim a free API key (50 lookups/day, 500/month; 20/day without a key).
   - **Bing Webmaster Tools**: Weekly Bing search impressions, broad impressions, 4-week momentum change and SVG sparklines via `GetKeywordStats`.
   - **Headline and demand strip**: The chosen keyword is shown at the top with its figures. Click any keyword in the table to choose it. The chart beside them shows how interest moves over time: for `seodata.dev` keywords, 36 months of views of the closest Wikipedia article (topic interest, not search volume, and no lookups used); for Bing keywords, their own weekly impressions.
2. **Ideas (Long-Tail Discovery)**
   - Merges autocomplete suggestions from **Google**, **YouTube** and **DuckDuckGo** (with question-word, preposition or A–Z expansions), context-checked **Datamuse** synonym swaps and **Bing Related Keywords**.
   - The headline counts the ideas found, and how many turned up in more than one source.
   - Select promising ideas and send them straight to **Volumes** (`Get volumes`) or export to CSV.
3. **Trends (Wikipedia Interest & Seasonality)**
   - Fetches 36 months of human Wikipedia pageviews (`Wikimedia REST API`) for matching articles in the target market's language. Shows average monthly views, year-on-year change, a three-year demand strip, and which months are usually busiest and quietest. Wikipedia's own overall change is shown beside it, because its traffic as a whole rises and falls.
   - Enter two or three topics to compare them on one chart, by views or as a percentage of each topic's own peak.
4. **Questions (Search & Community Intent)**
   - Lists the questions people type into **Google** (from autocomplete), grouped by how, what, why and so on, ready to look up or add to a project.
   - Searches **Stack Exchange** (11 sites including Stack Overflow, Webmasters, Software Engineering and UX) and **Hacker News** (`Ask HN` or all stories) to surface real questions, unanswered gaps and discussion threads, with a count for each source.
5. **My Site (Google and Bing Search Performance)**
   - **Google Search Console** (optional, see [GOOGLE-SETUP.md](../GOOGLE-SETUP.md)): read-only sign-in, then searches, pages and **competing pages** for the last 28 days, 3 months or 12 months, compared with the period before where Google has enough history. The headline is Google's full total, and the page says how much of it the list covers.
   - **Bing**: Connects to your **Bing Webmaster Tools** account (`GetUserSites`, `GetQueryStats`, `GetPageQueryStats`) to inspect the searches your own site or specific URLs rank for, with impressions, clicks, CTR and impression-weighted average position. The headline adds up all the searches, and the strip shows their total impressions over time.
   - Views narrow the list to searches **within reach** (positions 4–20), page-one searches with **few clicks**, and those **rising** or **falling** in the latest dates. A brand filter separates searches for your name from the rest.
6. **Plan (What to Work on Next)**
   - Groups the project's `seodata.dev` keywords into topics by the words they share. Near-duplicates are counted once in the totals.
   - Guesses each keyword's **search intent** from its wording. You can change it, and add tags and notes.
   - Scores each topic from volume, CPC, intent, trend and ranking difficulty. The sum is shown, the weights can be changed, and missing data is left out and named.
   - Shows your current Google position beside each keyword once you have loaded your Google searches on My site. It can count towards the score, but its weight starts at 0.
   - **Check difficulty** (optional, paid) asks `DataForSEO` how hard each keyword is to rank for, using your own account. It shows the cost and asks before spending anything, never repeats a request by itself, and keeps each figure for six months.
   - **Client report** makes a page to print or save as a PDF: the top topics, and, once you have loaded the site's searches on My site, opportunities and recent changes. Notes and tags are left out.
   - **Create brief** puts a topic's keywords, intent, questions and seasonality into one document to copy or download as Markdown.

## Privacy & API Key Architecture

- **Keys are stored only in your browser**: Both your `seodata.dev` API key and your `Bing Webmaster Tools` API key are kept in `sessionStorage` for the current tab only (or `localStorage` if you tick *"Remember key on this device"*).
- **DataForSEO login**: kept in the same way. It passes through this site's server, which doesn't store or log it.
- **Direct browser-to-API calls**: `seodata.dev`, `Wikimedia`, `Datamuse`, `Stack Exchange` and `Hacker News` requests run directly from the visitor's browser.
- **Minimal pass-through proxy (`/api/keyword-research/*`)**: Because Bing Webmaster Tools and the Google/YouTube/DuckDuckGo autocomplete endpoints do not send CORS headers, a lightweight serverless proxy forwards whitelisted read-only methods and parameters without storing or logging keys. Your Bing key passes through this proxy; your `seodata.dev` key never does.
- **Google Search Console**: Signing in happens on Google's own page. The long-lived token is encrypted (AES-256-GCM) into a cookie that page scripts can't read, and the server stores nothing. The page never receives a token. Only this site's own pages can use these addresses, and only accounts in `ALLOWED_EMAILS` can connect. Reports stay in memory; Google searches you add to a project are saved in the browser, and looking up their volume sends them to `seodata.dev`.
- **Who can use the proxy**: Only this site's own pages, plus any origins you list. Each visitor is limited to 150 proxy requests a minute. On the Node server, everyone on one IPv6 network (/64) counts as one visitor.
- **Content Security Policy**: The browser only runs this site's own code and only contacts the providers listed above. To add a provider, update `server/security-headers.ts` **and** `netlify.toml`; a test checks that they match. Fonts are self-hosted. Once a browser has visited over https, it refuses plain http for this address for a year (`Strict-Transport-Security`).
