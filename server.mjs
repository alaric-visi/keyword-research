/**
 * Standalone production server for Keyword Research Studio.
 * Serves the built files from ./dist and handles /api/keyword-research/*
 * (the pass-through proxy for Bing Webmaster Tools and autocomplete, and Google Search Console).
 *
 *   npm run build
 *   npm start
 *
 * Settings (environment variables, which `npm start` also reads from a file called .env):
 *   PORT             Port to listen on. Default 8765.
 *   ALLOWED_ORIGINS  Other websites allowed to call the proxy, separated by commas. Default: none.
 *   TRUST_PROXY      Set to 1 behind a reverse proxy, so visitors are told apart by the
 *                    address it reports. Leave unset otherwise, or visitors can fake it.
 *   For Google Search Console, see server/google-settings.ts.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { corsHeaders, json, originsFromEnv } from "./server/access.ts";
import { answerProxyRequest, sendReply } from "./server/node-adapter.ts";
import { isProxyPath } from "./server/proxy.ts";
import { createRateLimiter, visitorId } from "./server/rate-limit.ts";
import { SECURITY_HEADERS } from "./server/security-headers.ts";
import { resolveStatic } from "./server/static-path.ts";

const DIST_DIR = path.join(import.meta.dirname, "dist");
const PORT = Number(process.env.PORT || 8765);
/** How long a visitor may take to send a request, so that slow ones can't tie the server up. */
const REQUEST_TIMEOUT_MS = 30_000;
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const ALLOWED_ORIGINS = originsFromEnv();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const secondsToWait = createRateLimiter();

function visitorAddress(req) {
  // The last entry is the one our own reverse proxy added; earlier ones can be faked.
  const forwarded = TRUST_PROXY ? String(req.headers["x-forwarded-for"] ?? "").split(",").pop()?.trim() : "";
  return forwarded || req.socket.remoteAddress || "unknown";
}

function sendText(res, status, text, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", ...headers });
  res.end(text);
}

async function serveApi(req, res) {
  const wait = secondsToWait(visitorId(visitorAddress(req)));
  if (wait) {
    const cors = corsHeaders(req.headers.origin ?? null, ALLOWED_ORIGINS);
    return sendReply(res, json(429, { error: "Too many requests. Try again shortly." }, { ...cors, "Retry-After": String(wait) }));
  }
  return answerProxyRequest(req, res, ALLOWED_ORIGINS);
}

const sizeOf = (file) =>
  stat(file).then(
    (s) => (s.isFile() ? s.size : null),
    () => null,
  );

async function serveFile(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method not allowed", { Allow: "GET, HEAD" });
  const file = resolveStatic(DIST_DIR, pathname === "/" ? "/index.html" : pathname);
  const size = file && (await sizeOf(file));
  if (size === null) {
    const built = await sizeOf(path.join(DIST_DIR, "index.html"));
    return sendText(res, 404, built === null ? "Not found. Run `npm run build` first." : "Not found");
  }
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "Content-Length": size,
    // Files in /assets/ have a fingerprint in their name, so they never change.
    "Cache-Control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  });
  if (req.method === "HEAD") return res.end();
  await pipeline(createReadStream(file), res);
}

const server = http.createServer({ requestTimeout: REQUEST_TIMEOUT_MS }, async (req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  const pathname = (req.url ?? "/").split("?")[0];
  try {
    if (isProxyPath(pathname)) await serveApi(req, res);
    else await serveFile(req, res, pathname);
  } catch (err) {
    if (err?.code === "ERR_STREAM_PREMATURE_CLOSE") return; // The visitor left mid-download.
    console.error("Request failed:", err?.code ?? err?.name);
    if (res.headersSent) res.destroy();
    else sendText(res, 500, "Something went wrong on the server.");
  }
});

server.listen(PORT, () => {
  console.log(`Keyword Research Studio listening on http://localhost:${PORT}`);
});
