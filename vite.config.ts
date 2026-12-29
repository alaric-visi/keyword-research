import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type Connect } from "vite";
import { answerProxyRequest } from "./server/node-adapter.ts";
import { isProxyPath } from "./server/proxy.ts";
import { fillAbout } from "./src/content/about.ts";

/** Google's settings for local use. Settings already in the environment win. */
function loadEnv(): void {
  try {
    process.loadEnvFile();
  } catch {
    // There is no .env file, which is fine.
  }
}

/** Runs the proxy inside `npm run dev` and `npm run preview`. */
const proxy = (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
  if (!isProxyPath((req.url ?? "").split("?")[0])) return next();
  answerProxyRequest(req, res, []).catch(next);
};

export default defineConfig({
  plugins: [
    { name: "about-text", transformIndexHtml: { order: "pre", handler: fillAbout } },
    {
      name: "keyword-research-proxy",
      configureServer(server) {
        loadEnv();
        server.middlewares.use(proxy);
      },
      configurePreviewServer(server) {
        loadEnv();
        server.middlewares.use(proxy);
      },
    },
  ],
  // Small fonts would otherwise become data: addresses, which the security policy blocks.
  build: { assetsInlineLimit: 0 },
  server: { port: 5173 },
});
