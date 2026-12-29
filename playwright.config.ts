import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

const PORT = 18765;
const GOOGLE_PORT = 18766;
const site = `http://localhost:${PORT}`;
const google = `http://localhost:${GOOGLE_PORT}`;

// Runs the production build on the real server. Every provider is faked: Google by
// tests/support/pretend-google.mjs, because our server talks to it, and the rest in
// tests/e2e/fixtures.ts. So the tests never spend a lookup or need a key.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: "75%",
  reporter: "list",
  use: { baseURL: site, channel: "chrome", viewport: { width: 1280, height: 800 } },
  webServer: [
    { command: "node tests/support/pretend-google.mjs", env: { PRETEND_GOOGLE_PORT: String(GOOGLE_PORT) }, url: google, reuseExistingServer: false },
    {
      command: "npx vite build && npm start",
      env: {
        PORT: String(PORT),
        TRUST_PROXY: "1", // Lets a test be a visitor of its own, with its own request limit.
        SITE_URL: site,
        GOOGLE_CLIENT_ID: "test-client",
        GOOGLE_CLIENT_SECRET: "test-secret",
        GOOGLE_TEST_URL: google,
        SESSION_KEY: randomBytes(32).toString("base64"),
        ALLOWED_EMAILS: "owner@example.com",
      },
      url: site,
      reuseExistingServer: false,
    },
  ],
});
