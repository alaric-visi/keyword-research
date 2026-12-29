// The one way the app makes requests: every call has a time limit, can be
// cancelled, and retries only when that's safe and the provider allows it.

const TIMEOUT_MS = 15_000;
/** Longest "try again later" wait we'll sit through before reporting the failure instead. */
const MAX_WAIT_MS = 10_000;
const RETRYABLE = new Set([429, 502, 503, 504]);

export class CancelledError extends Error {
  constructor() {
    super("Cancelled.");
    this.name = "CancelledError";
  }
}

/** The request never produced a response: offline, blocked or timed out. */
export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly timedOut: boolean,
  ) {
    super(message);
    this.name = "ConnectionError";
  }
}

export interface HttpResult {
  status: number;
  ok: boolean;
  text: string;
  /** The parsed body, or undefined when it isn't JSON. */
  json: unknown;
}

export interface HttpOptions {
  /** Used in error messages, e.g. "Wikipedia". */
  service: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  method?: "GET" | "POST";
  body?: string;
  /** Extra attempts. Leave at 0 for calls that spend an allowance or change something. */
  retries?: number;
  timeoutMs?: number;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** How long a Retry-After header asks us to wait, or null when it's missing or unreadable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
  return Number.isNaN(ms) ? null : Math.max(0, ms);
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(new CancelledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function request(url: string, opts: HttpOptions): Promise<HttpResult> {
  const { service, signal, headers, method = "GET", body, retries = 0, timeoutMs = TIMEOUT_MS } = opts;

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new CancelledError();
    const timeout = AbortSignal.timeout(timeoutMs);
    let retryIn: number | null = null;
    try {
      const res = await fetch(url, { method, headers, body, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      const text = await res.text(); // Read here so the time limit covers the body too.
      if (attempt < retries && RETRYABLE.has(res.status)) retryIn = retryAfterMs(res.headers.get("Retry-After")) ?? backoff(attempt);
      if (retryIn === null || retryIn > MAX_WAIT_MS) return { status: res.status, ok: res.ok, text, json: parseJson(text) };
    } catch {
      if (signal?.aborted) throw new CancelledError();
      if (timeout.aborted) throw new ConnectionError(`${service} took too long to answer. Try again in a moment.`, true);
      if (attempt >= retries) throw new ConnectionError(`Couldn't reach ${service}. Check your connection and try again.`, false);
      retryIn = backoff(attempt);
    }
    await wait(retryIn, signal);
  }
}

/** Doubles each time, with jitter so parallel requests don't all retry together. */
const backoff = (attempt: number) => 500 * 2 ** attempt * (0.5 + Math.random() / 2);

export const isCancelled = (err: unknown): err is CancelledError => err instanceof CancelledError;
export const messageOf = (err: unknown) => (err instanceof Error && err.message ? err.message : "Something went wrong.");
