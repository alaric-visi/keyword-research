# Keyword Research Studio

A browser-based keyword research tool: search volume, long-tail ideas, interest over time, real questions, your own site's searches, and a scored plan of what to work on next.

Plain TypeScript and Vite with **no UI framework and no runtime packages on the server**. Projects live in the visitor's browser; there is no database.

![Volumes tab showing figures, an interest chart and a results table for "solar panels"](docs/screenshots/volumes.png)

<sub>All screenshots use made-up sample data.</sub>

| | |
|---|---|
| **Plan**: topics scored by priority<br>![Plan tab](docs/screenshots/plan.png) | **Trends**: compare up to three topics<br>![Trends tab](docs/screenshots/trends.png) |
| **Ideas**: autocomplete, merged by source<br>![Ideas tab](docs/screenshots/ideas.png) | **Questions**: what people search for and post<br>![Questions tab](docs/screenshots/questions.png) |
| **My site**: your Google or Bing searches<br>![My site tab](docs/screenshots/my-site.png) | **Client report**: print or save as a PDF<br>![Client report panel](docs/screenshots/client-report.png) |

[Feature guide](docs/guide.md) · [Google Search Console setup](GOOGLE-SETUP.md)

## Quick start

Needs Node 22.18 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. No keys are needed to start: Volumes gives 20 lookups a day without one.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server, with the API proxy built in |
| `npm run build` | Type check, then bundle to `dist/` |
| `npm start` | Serve `dist/` and the proxy on port 8765 |
| `npm run check` | Type check, lint, unit tests and browser tests, side by side |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["features/ and ui/"] --> Core["core/<br>pure logic"]
    UI --> Store["store/<br>browser storage"]
    UI --> Sources["sources/<br>one file per provider"]
  end
  Sources -->|"direct"| Open["seodata.dev, Wikimedia, Datamuse,<br>Stack Exchange, Hacker News"]
  Sources -->|"/api/keyword-research/*"| Proxy["server/<br>proxy"]
  Proxy --> Closed["Bing, autocomplete,<br>DataForSEO, Google Search Console"]
```

The proxy exists because those providers either block calls from a web page or need a login that shouldn't be used from one. It is written against the standard Fetch API, so the same code runs in three places: the Vite dev server, `server.mjs` and a Netlify Function.

| Folder | What it holds |
|---|---|
| `src/core/` | Pure logic, with no page access: topics, scoring, intent, importing, backups, reports |
| `src/sources/` | One file per data provider |
| `src/store/` | What the browser remembers. Saved lists merge safely when several browser tabs are open |
| `src/ui/` | Shared pieces: table, headline, charts, drawers |
| `src/features/` | One folder per tab, plus projects and keys |
| `src/styles/` | One stylesheet per area. Shared colours and fonts are at the top of `base.css` |
| `server/` | The proxy, Google sign-in, rate limit and security headers |
| `tests/` | `unit/` (Vitest), `e2e/` (Playwright), `support/` (a pretend Google) |

`src/app.ts` starts everything.

## Data providers

| Provider | Used for | Route | Access |
|---|---|---|---|
| seodata.dev | Volume, CPC, ad competition, related keywords | Direct | Optional free key |
| Wikimedia | Interest over time and seasonality | Direct | None |
| Datamuse | Synonym ideas | Direct | None |
| Stack Exchange, Hacker News | Questions and discussions | Direct | None |
| Google, YouTube, DuckDuckGo | Autocomplete ideas (unofficial endpoints) | Proxy | None |
| Bing Webmaster Tools | Bing volumes, related keywords, site searches | Proxy | Free key |
| Google Search Console | Site searches, pages, competing pages | Proxy | Google sign-in, off until [set up](GOOGLE-SETUP.md) |
| DataForSEO | Ranking difficulty | Proxy | Paid account, cost shown before each check |

Google Search Console and DataForSEO have so far been tested only against faked replies, not the live services.

## Priority score

Each topic scores 0 to 100: the weighted average of volume (40), intent (25), CPC (20), ranking difficulty (20), trend (15) and Google position (0). These are the default weights, and each project can change them. A part with no data is left out, never guessed, and a topic with no known search volume gets no score. The rules are in [`src/core/priority.ts`](src/core/priority.ts).

## Security

- **Keys** stay in the browser: `sessionStorage` by default, `localStorage` if the visitor ticks "Remember". The proxy passes on the Bing key and DataForSEO login without storing or logging them.
- **Google's token** is kept in an AES-256-GCM encrypted cookie that page scripts can't read. Only accounts in `ALLOWED_EMAILS` can connect.
- **The proxy** forwards a fixed list of calls, only for this site's own pages and any origins you list, at up to 150 requests a minute per visitor.
- **A strict Content Security Policy** allows only this site's code and the providers above.

More detail is in the [feature guide](docs/guide.md#privacy--api-key-architecture).

## Extending

- **Add a provider the browser calls directly**: add a file in `src/sources/`, then allow its address in both `server/security-headers.ts` and `netlify.toml`. A test checks that they match.
- **Add a provider behind the proxy**: write a `Service` in `server/` and register it in `server/proxy.ts`.
- **Add a results table**: describe its columns to `createTable` in `src/ui/table.ts`. Sorting, filtering, counting and tick boxes come with it.
- **Add a headline or chart**: use `showHeadline` in `src/ui/headline.ts` and `createStrip` in `src/ui/demand-strip.ts`.

## Tests

`npm run check` runs everything. For one part, use `npm run typecheck`, `npm run lint`, `npm test` or `npm run test:e2e`. The browser tests need Google Chrome, and run the production build on `server.mjs`. Every provider is faked, so tests need no keys and use no lookups.

## Deployment

**Netlify**: [`netlify.toml`](netlify.toml) already sets the build command, publish folder and function. If you use your own domain, add it to `ALLOWED_ORIGINS` or to the list in [`keyword-research-proxy.mts`](netlify/functions/keyword-research-proxy.mts).

**Any Node server**: run `npm run build`, then `npm start`. The running app needs only `dist/`, `server/`, `server.mjs` and `package.json`.

Settings are environment variables. `npm start` also reads them from a `.env` file.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8765` | Port for `npm start` |
| `ALLOWED_ORIGINS` | none | Other websites allowed to call the proxy, separated by commas |
| `TRUST_PROXY` | off | Set to `1` only behind a reverse proxy, so visitors are told apart by the address it reports. Otherwise visitors could fake theirs |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_KEY`, `ALLOWED_EMAILS`, `SITE_URL` | none | Google Search Console. See [GOOGLE-SETUP.md](GOOGLE-SETUP.md) |

The Node server counts requests in memory, so each process has its own limit.
