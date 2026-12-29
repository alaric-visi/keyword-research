# Phase 5 design: Google data, accounts and ranking difficulty

**Status, 23 December 2026: stage 5A is built and tested against a pretend Google.** It still needs one real connection, which only you can make: see [GOOGLE-SETUP.md](GOOGLE-SETUP.md). **Update, 29 December 2026: the difficulty scores in stage 5C are built** and tested against faked replies. They need one real check with your own DataForSEO account. Topics grouped by shared Google results are not built. Stage 5B is not approved or built. This document expands Phase 5 of [IMPROVEMENT-PLAN.md](IMPROVEMENT-PLAN.md).

## The recommendation

Build Phase 5 in three stages, and start with the first one only.

| Stage | What you get | What it adds to run | Recommendation |
|---|---|---|---|
| **5A. Google Search Console** | Your real Google searches, pages, clicks and positions, plus a report of pages competing with each other | Google sign-in and a few server settings. **No database** | **Built** |
| **5B. Accounts** | Projects saved online and available on any computer | A Postgres database, user accounts, deletion and backups | Decide after using 5A |
| **5C. Ranking difficulty** | A difficulty figure for each keyword, and topics grouped by shared Google results | A paid DataForSEO account, using each customer's own login | Optional. Decide after 5A |

**This changes the plan.** The plan said Google sign-in means accounts and a database. It doesn't have to. Google's long-lived access token can be encrypted by the server and kept in a cookie that page scripts can't read. The server then stores nothing about anyone. You get the most useful part sooner, there is no store of customer data to protect, and 5B can reuse the sign-in code.

What 5A gives up without a database: each browser connects separately, projects stay in the browser as they do today, and nothing can run overnight.

## Decisions for you

| Decision | My recommendation | Needed before |
|---|---|---|
| Start with 5A alone? | Yes | 5A |
| Who can connect Google at first? | Only you. Open it to others once it works on your own sites | 5A |
| Which web address will it live on? | `keyword-research.mikehiggins.me.uk`, which the server settings already list. Google needs the exact address | 5A |
| Where does it run? | Netlify, as already recommended. The design also works on your own Node server | 5A |
| Do you want projects on more than one computer? | If not, 5B can wait | 5B |
| Any budget for search data? | None yet. DataForSEO's minimum payment is $50 | 5C |

## Stage 5A: Google Search Console

**What differs from the design below:**

- **`ALLOWED_EMAILS` is required, not optional.** Leaving it out keeps Google off, so forgetting it can't let everyone in. `*` allows anyone.
- **Two more settings:** `SITE_URL`, and `GOOGLE_TEST_URL` for the tests.
- **The server code is in four files,** not two: `server/google.ts`, `google-sign-in.ts`, `google-settings.ts` and `sealed-cookie.ts`.
- **Searches that have gone are listed** as falling by 100%. The page says Google may only have hidden them for being rare.
- **"Load more" is on Searches only.** Pages and Competing pages say when there is more than Google sent.
- **Every results table now draws 500 rows at a time,** because sorting 5,000 took about 0.3 seconds.

### What it does

The **My site** tab gets a choice of Bing or Google. With Google it shows:

- **Searches**, with clicks, impressions, click rate and average position, for the last 28 days, 3 months or 12 months, compared with the period before.
- **The Phase 4 views**: positions 4–20, few clicks, rising, falling, and brand or non-brand. These rules already exist in `src/core/site-opportunities.ts`.
- **Pages**, and the searches each page appears for.
- **Competing pages**: searches where two or more of your pages each get a real share of impressions. It is labelled "worth checking", because two pages for one search is often fine, especially for your brand name.
- **On the Plan tab**, your current Google position beside each keyword. It can also count towards the priority score, but its weight starts at 0 so existing scores don't change without you choosing it.

**Not included:** changing anything in Search Console (access is read-only), checking whether pages are indexed, scheduled reports, and Google Analytics.

### How it fits together

```
 Browser                        Our server (Netlify or Node)          Google
 ───────                        ────────────────────────────          ──────
 My site tab ── connect ──────▶ google/start ───────────────────────▶ sign-in page
             ◀─ cookie ──────── google/callback ◀── one-time code ──── (you approve)
                                      └─── swaps the code for tokens ▶ token service
 My site tab ── "searches" ───▶ google/report
                                 1. opens the encrypted cookie
                                 2. gets a one-hour access token ────▶ token service
                                 3. asks for one fixed report ───────▶ Search Console
             ◀─ rows ───────────  trims the reply; stores nothing
```

The browser never receives a Google token. The page keeps the results in memory, so closing the tab clears them. Keywords you add to a project are saved in the browser, as now.

### Signing in

1. **Connect Google** opens Google's own page. It asks for read-only Search Console access and your email address. The email is only used to show which account is connected.
2. The server uses Google's recommended server-side method (authorisation code), with PKCE and one-time `state` and `nonce` values. These stop someone else's sign-in being slipped into your browser. They live for 10 minutes in a separate cookie.
3. The server checks Google's reply: issuer, audience, expiry, nonce, and that Search Console access was really granted, since people can untick it.
4. It encrypts the long-lived token (AES-256-GCM) into one cookie: `__Host-` prefix, `HttpOnly`, `Secure`, `SameSite=Strict`. The key is a server setting.
5. The connection ends after 30 days, or when you choose **Disconnect**. Disconnecting also tells Google to cancel the access, which ends it in every browser.

If the cookie were stolen, it could be used through our server until it expires or you disconnect. It couldn't be used directly with Google without our key. Only Search Console reading would be exposed.

### Server addresses

All sit under `/api/keyword-research/google/`, as a third service beside `bing` and `suggest` in `server/proxy.ts`.

| Address | Method | Purpose |
|---|---|---|
| `start` | GET | Sends you to Google |
| `callback` | GET | Receives you back, sets the cookie, returns to My site |
| `status` | GET | Whether you're connected, and as whom |
| `sites` | GET | The sites you can see in Search Console |
| `report` | POST | One of a fixed list of reports, for one site and period |
| `disconnect` | POST | Cancels the access and clears the cookie |

- **It is not an open door to Google.** The server accepts report names, not free-form queries.
- **Only this site's own pages can call these addresses.** The other sites on today's allowed list can't. The POST requests also need a matching origin.
- **An optional list of allowed emails** (`ALLOWED_EMAILS`) keeps it to you at first.
- **The browser security policy needs no loosening**, because the page never talks to Google directly.

### Working within Google's limits

| Google's rule | What the design does |
|---|---|
| Up to 25,000 rows per request, and about 50,000 rows a day for each search type | Loads 5,000 rows first, with "load more" |
| Netlify replies are limited to 6 MB | Shortens page addresses and sends compact rows |
| Final figures arrive 2–3 days late, dated in US Pacific time | Uses final figures only, and shows the last date included |
| Rare searches are hidden for privacy, so rows don't add up to the total | Fetches the true total separately and shows how much is hidden |
| Requests combining page and search are the most costly | Runs the competing-pages report only when you open it |
| 1,200 requests a minute for each user and site | Well above what one person needs. Keeps results for the visit to avoid repeats |

Search Console keeps 16 months of history. A 12-month view therefore can't be compared with a full previous year, and the app will say so rather than show a misleading change.

### When something goes wrong

| Problem | What you see | What happens |
|---|---|---|
| You decline, or untick Search Console | "Search Console access wasn't granted" and a way to try again | Nothing is saved |
| Access expired or was cancelled at Google | "Reconnect Google" | The cookie is cleared. Results on screen stay |
| Google's limit is reached | "Google's limit was reached. Try again in 15 minutes" | No automatic retry, as that would use more of the limit |
| Google is slow or down | A plain error with **Try again** | One retry after a short, slightly random wait |
| No sites in the account | How to add a site to Search Console | – |
| Google isn't set up on this server | The Google option is hidden | Everything else works as it does today |

### Google's rules, and what only you can do

I can't create accounts, accept terms or enter secrets for you. You would need to:

1. Create a Google Cloud project, turn on the Search Console API, and create a web sign-in client with the exact return address.
2. Put three values into the server's settings: Google's client ID and secret, and an encryption key you generate with a command I'd supply.
3. Before opening it to others: publish a privacy policy and home page on the same domain, and confirm you own the domain.

**For your own use first**, Google now has a "Personal" project type. It needs no review and has no weekly expiry, but it only works for the account that created it and can never be converted. So public launch needs a second project. Google asks for separate test and production projects anyway.

**Avoid Google's "Testing" status for daily use.** Connections there expire after 7 days.

**One open question: does Google class this permission as "sensitive"?** I couldn't confirm it. One developer reports the console calling read-only access non-sensitive. Another project says its Search Console access goes through sensitive review, but it asks for fuller access than we would. Google only shows the answer in the console. It affects public launch only:

- **Not sensitive:** a check of your name, logo and domain.
- **Sensitive:** also a written reason and a demonstration video. Google says this can take up to 10 days. Until approved, people see a warning and only 100 can ever connect.

**Passing searches to other services.** Google limits sharing this data with third parties. If you add a Google search to Keywords and look up its volume, that search goes to seodata.dev. The app will say so at that point and leave the choice to you. The privacy policy must say it too.

### Changes to existing code

| File | Change |
|---|---|
| `server/google.ts`, `server/sealed-cookie.ts` (new) | Sign-in, reports, encryption. Uses Node's built-in tools, so no new packages |
| `server/access.ts` | Allow POST for this service only, with the stricter origin rule |
| `server/node-adapter.ts` | Pass on request bodies, and send several cookies. Today it would drop all but one |
| `netlify/functions/keyword-research-proxy.mts` | Allow POST |
| `src/sources/google.ts` (new) | Fetches reports and checks their shape |
| `src/core/site-opportunities.ts` | Accept period totals as well as Bing's dated rows |
| `src/core/competing-pages.ts` (new) | The competing-pages rule |
| `src/features/my-site/` | The Bing or Google choice, and the new views |
| `src/core/priority.ts` | The optional position part |

### How it will be tested

- A **pretend Google** on this computer, used by the automated tests, covering every row in the error table.
- Sign-in attacks: wrong or reused `state`, wrong nonce, wrong audience, an altered cookie, an expired cookie, and requests from another site.
- A check that no token or email appears in logs, error messages or replies to the page, other than the email shown to its owner.
- The existing 152 unit and 77 browser tests, plus the accessibility checks.
- **With your help:** one real connection to your own Search Console. I can't do that part alone.

**5A is finished when** you can connect, see figures that match Search Console for the same dates, open the competing-pages report, disconnect, and find the app gone from your Google account's connected apps.

## Stage 5B: accounts and saved projects

This is an outline. I'd confirm the details with you before building it.

**Sign-in.** Google only, reusing 5A, so there are no passwords to store. The app still works without an account, as it does now. Connecting Search Console stays a separate choice from signing in.

**Sessions.** The cookie changes to a random ID. The database stores only a scrambled copy (a hash), so a leaked database can't be used to sign in. Sessions end after 14 days unused or 90 days in total. "Sign out everywhere" becomes possible.

**Database.** Postgres, through the standard `pg` package, which would be the app's first runtime dependency. The same code would work with Netlify Database, another provider or your own server.

| Table | Holds |
|---|---|
| `users` | Google's ID for the person, email, date joined |
| `sessions` | Hashed session ID, user, expiry dates |
| `google_connections` | Encrypted Google token, date connected |
| `provider_keys` | Encrypted keys for seodata.dev, Bing and DataForSEO, if the person chooses to save them |
| `projects` | Name, notes, score weights |
| `project_lists` | The keyword and Bing lists, in the format the browser already uses, with a version number |
| `events` | Sign-ins, connections and deletions. No keywords, and no tokens |

**Keeping customers apart.** Every table except `users` carries the user's ID, and `users` is limited to your own row. The code filters by it, and Postgres enforces the same rule itself (row-level security), so one forgotten filter can't expose someone else's work. The app connects with a limited database role. Asking for another person's project returns "not found". Automated tests try to read, change and delete across two accounts on every address.

**Moving projects online.** On first sign-in the app offers to **copy** your browser projects to your account. The browser copy stays until you remove it. If the same project changes on two computers, the version number catches it and the app keeps both copies rather than overwriting one.

**Deleting an account** cancels Google's access, then removes every row. Backups still hold the data until they expire: Netlify keeps scheduled backups for 1 to 14 days, depending on plan.

**A risk to settle first:** Netlify gives each preview deployment a copy of the live database. Previews must be restricted to you, or use an empty database, before real customers sign up.

**Later, if useful:** nightly collection would build history beyond Google's 16 months. It needs 5B and more storage, so it isn't in this phase.

## Stage 5C: ranking difficulty and search results

**Provider.** DataForSEO, with each customer's own login. seodata.dev still lists difficulty and search results as "coming soon", so I'd check there again first, as it could be cheaper and needs no new provider.

| Job | Listed price, December 2026 | Example |
|---|---|---|
| Difficulty score, 0–100 | $0.012 per request, plus $0.00012 per keyword | 1,000 keywords: about **$0.13** |
| Google's top 10, immediately | $0.004 per search | 100 keywords: **$0.40** |
| Google's top 10, queued (about 5 minutes on average, up to 45 or more) | $0.0012 per search | 100 keywords: **$0.12** |

The $0.60 per 1,000 searches in the plan is now the price with a new quality check switched off. With the check, which is on by default, it is $1.20.

- **Start with difficulty scores.** They cost far less, and add the "difficulty" part missing from the priority score.
- **Then group topics by shared results.** This is more reliable than shared words, but needs a paid search for every keyword.
- **Always show the cost first**, and ask before spending. Results are kept with their date so nothing is paid for twice.
- **Name the source.** Difficulty is DataForSEO's own estimate, not a Google figure.
- **The login** can work like the Bing key does today, passing through the server without being stored. Saving it to an account needs 5B.

**Google Trends** is still an application-only trial. You could apply, but nothing here depends on it.

## Running costs

| Stage | Cost |
|---|---|
| 5A | The Search Console API is free. Netlify usage should be small |
| 5B | Netlify Database uses credits while awake: 10 for each hour at the smallest size. The free plan stops at 48 hours a month. The $20 Pro plan's 3,000 credits would cover about 300 hours, less whatever the site itself uses |
| 5C | Paid by each customer to DataForSEO, with a $50 minimum payment |

Netlify Database is only on Netlify's newer credit-based plans. I don't know which plan you're on, so check this before 5B.

## Alternatives I considered

| Option | Why not |
|---|---|
| **Browser talks straight to Google, with no server part** | The smallest build, and Google allows it. But you must click to reconnect about every hour, tokens sit in the page, and Google rates it as the less secure method |
| **Accounts and database first**, as planned | More to build, run and protect before you see any Google data |
| **A hosted sign-in service** | Saves some work in 5B, but adds another company, another cost and another place holding customer data. Worth another look if you want email or company sign-in |
| **A Google service account**, added by hand to each site | Fine for your own sites, awkward for customers |
| **Google's bulk export to BigQuery** | Gives fuller data, but every customer would need their own Google Cloud setup |

## Risks

| Risk | What reduces it |
|---|---|
| Google changes its rules or delays approval | Your own use doesn't depend on approval. Check the permission's class on day one |
| The encryption key leaks | It lives only in server settings and can be replaced. Replacing it makes everyone reconnect |
| Large sites are slow | Limited first load, and tables measured with 5,000 rows before finishing |
| The competing-pages report raises false alarms | Minimum share and impressions, brand searches set aside, and rules tuned on your real data |
| Netlify runs functions in the US by default | Mention it in the privacy policy, or choose a European region in 5B, before storing customer data |

## Joining the wider toolset later

- Google code is a separate service with its own addresses, so other tools can use it.
- The cookie belongs to one web address. Tools on other addresses would each need to connect, or share a sign-in service built at that point.
- Google's sign-in page won't open inside a frame. If the app is ever embedded that way, connecting must open in the full window.
- 5B's tables identify a user, not a team. Shared workspaces would add a workspace ID, so I'd ask about teams before building 5B.

## How sure I am

| Finding | Evidence |
|---|---|
| Google's limits, token expiry, Personal projects, data policy | Read in Google's documentation today |
| Google's sign-in service supports PKCE, and its API accepts browser requests | Tested today, without an account |
| Netlify limits and database terms | Read in Netlify's documentation today |
| DataForSEO prices and $50 minimum | Read on its own site today. Not tested |
| seodata.dev's planned features | Read in its published notes today |
| The current server would drop extra cookies and request bodies | Read in `server/node-adapter.ts`; the cookie part also tested |
| The encrypted cookie fits a browser's 4 KB limit | Tested with the longest token Google allows: 1.1 KB |
| Whether the permission is "sensitive" | **Not settled.** Only Google's console shows it |
| A Personal project works with this kind of sign-in client | **Not confirmed.** Check when creating it |
| Netlify Database allows a limited role | **Not confirmed.** Check at the start of 5B |

## Skills used

`auth-authz-patterns` (sign-in, cookies, tokens), `multi-tenancy-patterns` (keeping customers apart) and `engineering:system-design` (structure, trade-offs, what to revisit).

## Sources

**Google:** [usage limits](https://developers.google.com/webmaster-tools/limits) · [getting performance data](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data) · [query reference](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) · [hidden searches and row limits](https://developers.google.com/search/blog/2022/10/performance-data-deep-dive) · [16 months of history](https://developers.google.com/search/blog/2018/01/introducing-new-search-console) · [choosing a sign-in method](https://developers.google.com/identity/oauth2/web/guides/choose-authorization-model) · [token rules](https://developers.google.com/identity/protocols/oauth2) · [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies) · [Personal, Testing and Production](https://support.google.com/cloud/answer/15549945) · [when review isn't needed](https://support.google.com/cloud/answer/13464323) · [sensitive permission review](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) · [user data policy](https://developers.google.com/terms/api-services-user-data-policy) · [Trends API trial](https://developers.google.com/search/apis/trends)

**The "sensitive" question:** [a developer's account](https://brokenseo.net/blog/google-oauth-verification-sensitive-scopes) · [a project whose fuller access is reviewed as sensitive](https://github.com/corsairdev/corsair/pull/2957)

**Netlify:** [function limits](https://docs.netlify.com/build/functions/configuration/) · [database](https://docs.netlify.com/build/data-and-storage/netlify-database/) · [database costs and limits](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/) · [plans](https://www.netlify.com/pricing/)

**Search data:** [DataForSEO difficulty prices](https://dataforseo.com/pricing/dataforseo-labs/dataforseo-google-api) · [search result prices](https://dataforseo.com/pricing/serp/google-organic-serp-api) · [minimum payment](https://dataforseo.com/help-center/minimum-payment) · [seodata.dev notes](https://seodata.dev/llms.txt)
