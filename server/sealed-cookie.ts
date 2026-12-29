// Cookies only this server can read or change: AES-256-GCM with the SESSION_KEY setting.
// Page scripts can't read them either (HttpOnly).

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
export const KEY_BYTES = 32;

export interface CookieKind {
  name: string;
  maxAgeSeconds: number;
  /** Lax cookies come back with the visitor from another site, such as Google's sign-in page. Strict ones don't. */
  sameSite: "Lax" | "Strict";
}

/** The name is sealed in too, so one kind of cookie can't be passed off as another. */
export function seal(value: object, { name, maxAgeSeconds }: CookieKind, key: Buffer, now = Date.now()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv).setAAD(Buffer.from(name));
  const text = JSON.stringify({ value, expires: now + maxAgeSeconds * 1000 });
  return Buffer.concat([iv, cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

/** The sealed value, or null if it's missing, altered, expired or sealed with another key. */
export function open(sealed: string | null, { name }: CookieKind, key: Buffer, now = Date.now()): Record<string, unknown> | null {
  if (!sealed) return null;
  try {
    const bytes = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv(ALGORITHM, key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(name)).setAuthTag(bytes.subarray(-TAG_BYTES));
    const text = Buffer.concat([decipher.update(bytes.subarray(IV_BYTES, -TAG_BYTES)), decipher.final()]).toString("utf8");
    const { value, expires } = JSON.parse(text);
    return expires > now ? value : null;
  } catch {
    return null;
  }
}

/** "__Host-" stops other sites on the same domain setting the cookie. It needs https, so it's left off on localhost. */
const fullName = (name: string, secure: boolean) => (secure ? `__Host-${name}` : name);

export function cookieHeader({ name, maxAgeSeconds, sameSite }: CookieKind, value: string, secure: boolean): string {
  return `${fullName(name, secure)}=${value}; Path=/; Max-Age=${value ? maxAgeSeconds : 0}; HttpOnly; SameSite=${sameSite}${secure ? "; Secure" : ""}`;
}

export function readCookie(headers: Headers, { name }: CookieKind, secure: boolean): string | null {
  const start = `${fullName(name, secure)}=`;
  const found = (headers.get("Cookie") ?? "").split("; ").find((c) => c.startsWith(start));
  return found ? found.slice(start.length) : null;
}
