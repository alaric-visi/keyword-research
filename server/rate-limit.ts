// Per-visitor request limit for the standalone Node server. Netlify has its own
// (see the config in netlify/functions/keyword-research-proxy.mts); keep the numbers the same.
// Counts live in memory, which is right for one process but not for several.

import { isIPv6 } from "node:net";

export const LIMIT = 150;
export const WINDOW_MS = 60_000;

/**
 * Who a request counts against. Providers give each IPv6 customer a whole network (the
 * first four groups), so counting single addresses would let one visitor use millions.
 */
export function visitorId(address: string): string {
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, ""); // An IPv4 address written as IPv6.
  if (!isIPv6(plain)) return plain;
  const [start, end] = plain.split("::").map((half) => half.split(":").filter(Boolean));
  const zeros = end ? Array<string>(8 - start.length - end.length).fill("0") : [];
  return [...start, ...zeros, ...(end ?? [])].slice(0, 4).join(":");
}

export function createRateLimiter(limit = LIMIT, windowMs = WINDOW_MS) {
  const visits = new Map<string, number[]>();
  let lastSweep = 0;

  /** Returns 0 when the request may go ahead, or how many seconds to wait. */
  return (visitor: string, now = Date.now()): number => {
    if (now - lastSweep > windowMs) {
      lastSweep = now;
      for (const [id, times] of visits) if (times[times.length - 1] <= now - windowMs) visits.delete(id);
    }
    const recent = (visits.get(visitor) ?? []).filter((t) => t > now - windowMs);
    visits.set(visitor, recent);
    if (recent.length >= limit) return Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
    recent.push(now);
    return 0;
  };
}
