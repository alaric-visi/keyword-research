// Routes <prefix>/bing/* and <prefix>/suggest/* to the right pass-through
// proxy. Shared by the Vite dev server (vite.config.ts), the Cloudflare
// Worker (worker/index.ts) and the Netlify Function used on the portfolio site.

import { handleBingRequest, json } from "./bing-proxy";
import { handleSuggestRequest } from "./suggest-proxy";

export const API_PREFIX = "/api";

export function handleApiRequest(req: Request, allowedOrigins?: string[], prefix = API_PREFIX): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (path.startsWith(`${prefix}/bing/`)) {
    return handleBingRequest(req, { prefix: `${prefix}/bing`, allowedOrigins });
  }
  if (path.startsWith(`${prefix}/suggest/`)) {
    return handleSuggestRequest(req, `${prefix}/suggest`, allowedOrigins);
  }
  return Promise.resolve(json(404, { error: "Not found" }, {}));
}
