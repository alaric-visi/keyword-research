// Lets Node's own web server (server.mjs and Vite's) use the proxy, which speaks the Fetch API.

import type { IncomingMessage, ServerResponse } from "node:http";
import { json } from "./access.ts";
import { handleProxyRequest } from "./proxy.ts";

/** All that any service uses. Some others, such as TRACE, can't be made into a Request at all. */
const METHODS = ["GET", "POST", "OPTIONS"];

/** Enough for 1,000 of the longest keywords in any alphabet. */
const MAX_BODY_BYTES = 320_000;

/** Null when it's too long. */
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function sendReply(res: ServerResponse, reply: Response): Promise<void> {
  const text = await reply.text();
  const cookies = reply.headers.getSetCookie(); // Each needs a header of its own.
  res.writeHead(reply.status, { ...Object.fromEntries(reply.headers), ...(cookies.length && { "set-cookie": cookies }) });
  res.end(text);
}

async function replyTo(req: IncomingMessage, allowedOrigins: string[]): Promise<Response> {
  if (!METHODS.includes(req.method ?? "")) return json(405, { error: "Method not allowed" }, { Allow: METHODS.join(", ") });
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const body = req.method === "POST" ? await readBody(req) : undefined;
  if (body === null) return json(413, { error: "Too long" }, { Connection: "close" });
  return handleProxyRequest(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: body && new Uint8Array(body) }), allowedOrigins);
}

export const answerProxyRequest = async (req: IncomingMessage, res: ServerResponse, allowedOrigins: string[]) => sendReply(res, await replyTo(req, allowedOrigins));
