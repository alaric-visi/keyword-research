// Sent with every page by server.mjs. netlify.toml repeats these because it
// can't import code; tests/unit/proxy-security.test.ts checks they match.

const PROVIDERS = [
  "https://api.seodata.dev",
  "https://api.datamuse.com",
  "https://*.wikipedia.org",
  "https://wikimedia.org",
  "https://api.stackexchange.com",
  "https://hn.algolia.com",
];

export const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self' data:",
    `connect-src 'self' ${PROVIDERS.join(" ")}`,
    "form-action 'self'",
    "frame-ancestors 'self'",
    "base-uri 'none'",
  ].join("; "),
  // Browsers ignore this over plain http, so it does nothing on localhost.
  "Strict-Transport-Security": "max-age=31536000",
  "Cross-Origin-Opener-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
