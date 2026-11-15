/**
 * Netlify Function: pass-through proxy for the Keyword Research Studio.
 * Location: netlify/functions/keyword-research-proxy.mts, with the shared code in netlify/lib/keyword-research/.
 *
 * Bing Webmaster Tools and the Google, YouTube and DuckDuckGo autocomplete endpoints send no CORS
 * headers, so the browser can't read them directly. This forwards a fixed set of methods and
 * parameters only (it is not an open proxy):
 *   /api/keyword-research/bing/<GetKeywordStats|GetRelatedKeywords|GetUserSites|GetQueryStats|GetPageQueryStats>
 *   /api/keyword-research/suggest/<google|youtube|duckduckgo>
 * Each visitor's own Bing API key arrives in the X-Bing-Api-Key header and is never stored or logged.
 */
import type { Config } from '@netlify/functions';
import { handleApiRequest } from '../lib/keyword-research/index';

const PREFIX = '/api/keyword-research';

const envOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Browsers only send Origin on cross-site requests, so same-site calls always pass; this stops
// other websites from using the proxy from their pages. Netlify sets URL and DEPLOY_PRIME_URL.
const allowedOrigins = [
  'https://keyword-research.mikehiggins.me.uk',
  'https://mikehiggins.me.uk',
  'https://www.mikehiggins.me.uk',
  process.env.URL,
  process.env.DEPLOY_PRIME_URL,
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:4321',
  'http://localhost:8888',
  'http://localhost:8765',
  ...envOrigins,
].filter((o): o is string => Boolean(o));

export default (req: Request) => handleApiRequest(req, allowedOrigins, PREFIX);

export const config: Config = {
  path: `${PREFIX}/*`,
  method: ['GET', 'OPTIONS'],
  // An Ideas run with "A to Z" on all three engines sends about 110 requests in a burst; question words about 45.
  rateLimit: { windowLimit: 150, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

