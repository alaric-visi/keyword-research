/**
 * Netlify Function: pass-through proxy for the Keyword Research Studio.
 * Location: netlify/functions/keyword-research-proxy.mts, with the shared code in server/.
 *
 * Bing Webmaster Tools and the Google, YouTube and DuckDuckGo autocomplete endpoints send no CORS
 * headers, so the browser can't read them directly. This forwards a fixed set of methods and
 * parameters only (it is not an open proxy):
 *   /api/keyword-research/bing/<GetKeywordStats|GetRelatedKeywords|GetUserSites|GetQueryStats|GetPageQueryStats>
 *   /api/keyword-research/suggest/<google|youtube|duckduckgo>
 *   /api/keyword-research/difficulty/check, for ranking difficulty from DataForSEO
 *   /api/keyword-research/google/<start|callback|status|sites|report|disconnect>, for Search Console
 * Each visitor's own Bing API key and DataForSEO login arrive in headers and are never stored or logged.
 * Google Search Console stays off until its settings are added (see server/google-settings.ts).
 */
import type { Config } from '@netlify/functions';
import { originsFromEnv } from '../../server/access.ts';
import { handleProxyRequest } from '../../server/proxy.ts';

// This site's own pages can always call the proxy. These are the other origins that may. Netlify sets URL and DEPLOY_PRIME_URL.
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
  ...originsFromEnv(),
].filter((o): o is string => Boolean(o));

export default (req: Request) => handleProxyRequest(req, allowedOrigins);

export const config: Config = {
  path: '/api/keyword-research/*',
  method: ['GET', 'POST', 'OPTIONS'],
  // Keep in step with server/rate-limit.ts.
  // An Ideas run with "A to Z" on all three engines sends about 110 requests in a burst; question words about 45.
  rateLimit: { windowLimit: 150, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

