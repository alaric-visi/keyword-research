// The proxy: /api/keyword-research/bing/*, /suggest/*, /difficulty/* and /google/*.
// It uses only the standard Fetch API, so the same code runs in the Vite dev
// server (vite.config.ts), the Node server (server.mjs) and the Netlify Function.

import { checkAccess, json } from "./access.ts";
import { bing } from "./bing.ts";
import { difficulty } from "./difficulty.ts";
import { handleGoogle } from "./google.ts";
import { suggest } from "./suggest.ts";

/** One provider behind the proxy. `name` is the last part of the address. */
export interface Service {
  /** GET unless it says otherwise. */
  method?: "POST";
  handle(name: string, params: URLSearchParams, req: Request): Promise<Response>;
  /** The error shape this service's callers expect. */
  error(message: string): unknown;
}

const PREFIX = "/api/keyword-research/";
const SERVICES: Record<string, Service> = { bing, suggest, difficulty };

export const isProxyPath = (pathname: string) => pathname.startsWith(PREFIX);

/** allowedOrigins lists other sites that may call the proxy; this site's own pages always can. */
export async function handleProxyRequest(req: Request, allowedOrigins: string[]): Promise<Response> {
  try {
    const url = new URL(req.url);
    const [, key, name] = /^([^/]+)\/+(.*)$/.exec(url.pathname.slice(PREFIX.length)) ?? [];
    if (isProxyPath(url.pathname) && key === "google") return await handleGoogle(name, req); // Has stricter rules of its own.
    const service = isProxyPath(url.pathname) && Object.hasOwn(SERVICES, key ?? "") ? SERVICES[key] : null;
    if (!service) return json(404, { error: "Not found" });

    const { cors, refusal } = checkAccess(req, allowedOrigins, service.method);
    if (refusal) return json(refusal.status, service.error(refusal.message), cors);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const reply = await service.handle(name, url.searchParams, req);
    for (const [header, value] of Object.entries(cors)) reply.headers.set(header, value);
    return reply;
  } catch (err) {
    // Name only: messages can include the address, which carries the visitor's Bing key.
    console.error("Proxy request failed:", err instanceof Error ? err.name : typeof err);
    return json(500, { error: "Something went wrong on the server." });
  }
}
