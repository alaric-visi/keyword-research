// The settings Google Search Console needs. Without all of them the feature is switched off.

import { KEY_BYTES } from "./sealed-cookie.ts";

export interface GoogleSettings {
  clientId: string;
  clientSecret: string;
  sessionKey: Buffer;
  /** This site's own address, e.g. "https://example.com". */
  site: string;
  secure: boolean;
  isAllowed(email: string): boolean;
  urls: { signIn: string; token: string; revoke: string; api: string };
}

const GOOGLE_URLS = {
  signIn: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  revoke: "https://oauth2.googleapis.com/revoke",
  api: "https://www.googleapis.com/webmasters/v3",
};

const pretendUrls = (base: string) => ({ signIn: `${base}/sign-in`, token: `${base}/token`, revoke: `${base}/revoke`, api: `${base}/api` });

const isLocal = ({ hostname }: URL) => hostname === "localhost" || hostname === "127.0.0.1";

let complained = "";
function off(problem: string): null {
  if (problem !== complained) console.warn(`Google Search Console is off: ${problem}`);
  complained = problem;
  return null;
}

/**
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  From the Google Cloud console.
 *   SESSION_KEY     Encrypts the sign-in cookie. 32 random bytes in base64.
 *   ALLOWED_EMAILS  Google accounts that may connect, separated by commas, or * for anyone.
 *   SITE_URL        This site's address. Netlify's own URL setting is used if it's missing.
 *   GOOGLE_TEST_URL A pretend Google for tests. Ignored unless SITE_URL is this computer.
 */
export function googleSettings(env: Record<string, string | undefined> = process.env): GoogleSettings | null {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;
  if (!clientId && !clientSecret) return null; // Not wanted, so there's nothing to report.
  if (!clientId || !clientSecret) return off("set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");

  const sessionKey = Buffer.from(env.SESSION_KEY ?? "", "base64");
  if (sessionKey.length !== KEY_BYTES) return off("SESSION_KEY must be 32 random bytes in base64.");

  const emails = (env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!emails.length) return off("set ALLOWED_EMAILS to the Google accounts that may connect, or * for anyone.");

  const address = URL.parse(env.SITE_URL || env.URL || "");
  if (!address) return off("set SITE_URL to this site's address.");
  const secure = address.protocol === "https:";
  if (!secure && !(address.protocol === "http:" && isLocal(address))) return off("SITE_URL must start with https://.");

  return {
    clientId,
    clientSecret,
    sessionKey,
    site: address.origin,
    secure,
    isAllowed: (email) => emails.includes("*") || emails.includes(email.toLowerCase()),
    urls: env.GOOGLE_TEST_URL && isLocal(address) ? pretendUrls(env.GOOGLE_TEST_URL) : GOOGLE_URLS,
  };
}
