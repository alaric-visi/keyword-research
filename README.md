# Keyword Research Studio

**Keyword Research Studio** is a browser-based keyword research application built on open and bring-your-own-key search intelligence sources. It combines monthly search volume, cost per click (CPC) and ad competition across 50+ countries (`seodata.dev`), weekly Bing impression trends (`Bing Webmaster Tools`), multi-engine autocomplete and synonym ideas (`Google`, `YouTube`, `DuckDuckGo`, `Datamuse`, `Bing`), three-year topic interest and seasonality (`Wikimedia Pageviews API`), and real community questions (`Stack Exchange` and `Hacker News`).

## Research Modes

1. **Volumes (`seodata.dev` & `Bing Webmaster Tools`)**
   - **`seodata.dev`**: Monthly search volume, CPC, ad competition and automatically discovered related keywords across 50+ countries. Includes inline email verification to claim a free API key (50 lookups/day, 500/month; 20/day without a key).
   - **Bing Webmaster Tools**: Weekly Bing search impressions, broad impressions, 4-week momentum change and SVG sparklines via `GetKeywordStats`.
2. **Ideas (Long-Tail Discovery)**
   - Merges autocomplete suggestions from **Google**, **YouTube** and **DuckDuckGo** (with question-word, preposition or A–Z expansions), context-checked **Datamuse** synonym swaps and **Bing Related Keywords**.
   - Select promising ideas and send them straight to **Volumes** (`Get volumes`) or export to CSV.
3. **Trends (Wikipedia Interest & Seasonality)**
   - Fetches 36 months of human Wikipedia pageviews (`Wikimedia REST API`) for matching articles in the target market's language, plotting interactive monthly trajectories and 12-month seasonality bars.
4. **Questions (Community Intent)**
   - Searches **Stack Exchange** (11 sites including Stack Overflow, Webmasters, Software Engineering and UX) and **Hacker News** (`Ask HN` or all stories) to surface real questions, unanswered gaps and discussion threads.
5. **My Site (Bing Search Performance)**
   - Connects to your **Bing Webmaster Tools** account (`GetUserSites`, `GetQueryStats`, `GetPageQueryStats`) to inspect the searches your own site or specific URLs rank for, with impressions, clicks, CTR and impression-weighted average position.

## Privacy & API Key Architecture

- **Keys stay in your browser**: Both your `seodata.dev` API key and your `Bing Webmaster Tools` API key are kept in `sessionStorage` for the current tab only (or `localStorage` if you tick *"Remember key on this device"*).
- **Direct browser-to-API calls**: `seodata.dev`, `Wikimedia`, `Datamuse`, `Stack Exchange` and `Hacker News` requests run directly from the visitor's browser.
- **Minimal pass-through proxy (`/api/keyword-research/*`)**: Because Bing Webmaster Tools and the Google/YouTube/DuckDuckGo autocomplete endpoints do not send CORS headers, a lightweight serverless proxy forwards whitelisted read-only methods and parameters without storing or logging keys.

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

The Vite development server starts at `http://localhost:5173` with the built-in `/api/keyword-research/*` proxy middleware enabled automatically.

## Building for Production

```bash
npm run build
```

This compiles TypeScript and bundles the static application into `./dist`.

## Deployment Options

### Option 1: Netlify (Recommended for Subdomain Hosting)

This repository includes a preconfigured [`netlify.toml`](./netlify.toml) and Netlify Function ([`netlify/functions/keyword-research-proxy.mts`](./netlify/functions/keyword-research-proxy.mts)).

- **Build command**: `npm run build`
- **Publish directory**: `dist`
- **Functions directory**: `netlify/functions`
- **Optional environment variable**: Set `ALLOWED_ORIGINS` (comma-separated) if hosting on a custom domain not already listed in `netlify/functions/keyword-research-proxy.mts` (Netlify automatically allows `process.env.URL` and `process.env.DEPLOY_PRIME_URL`).

### Option 2: Standalone Node Server

You can also run the built application and API proxy on any Node 20+ server or container:

```bash
npm run build
npm start
```

By default, `server.mjs` listens on `http://localhost:8765` (configurable via `PORT`).

