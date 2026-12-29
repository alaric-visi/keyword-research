import http from "node:http";
import { expect, test } from "@playwright/test";

test("pages carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["content-security-policy"]).toContain("default-src 'none'");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["strict-transport-security"]).toContain("max-age=");
});

test("missing files are reported as missing", async ({ request }) => {
  expect((await request.get("/assets/nope.js")).status()).toBe(404);
  expect((await request.delete("/")).status()).toBe(405);
});

test("unusual requests to the proxy are refused, not treated as faults", async () => {
  const ask = (method: string, body?: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      const req = http.request({ port: 18765, path: "/api/keyword-research/suggest/google?q=a", method, headers: { "X-Forwarded-For": "192.0.2.50" } }, (res) => resolve(res.resume().statusCode));
      req.on("error", reject).end(body);
    });
  expect(await ask("TRACE")).toBe(405);
  expect(await ask("POST", "x".repeat(400_000))).toBe(413);
});

// Refused requests still count towards the limit, so this never contacts a provider.
test("unlisted websites are refused, then rate-limited", async ({ request }) => {
  const ask = () => request.get("/api/keyword-research/suggest/google?q=a", { headers: { Origin: "https://evil.example" } });
  expect((await ask()).status()).toBe(403);
  const statuses = (await Promise.all(Array.from({ length: 155 }, ask))).map((r) => r.status());
  expect(statuses).toContain(429);
  expect(Number((await ask()).headers()["retry-after"])).toBeGreaterThan(0);
});
