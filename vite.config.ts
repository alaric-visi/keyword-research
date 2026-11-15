import { defineConfig, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiRequest } from './netlify/lib/keyword-research/index';

function createProxyMiddleware() {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? '';
    const pathname = url.split('?')[0] ?? '';

    const prefix = pathname.startsWith('/api/keyword-research/')
      ? '/api/keyword-research'
      : pathname.startsWith('/api/bing/') || pathname.startsWith('/api/suggest/')
        ? '/api'
        : null;

    if (!prefix) {
      return next();
    }

    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      const webReq = new Request(`http://localhost${url}`, {
        method: req.method || 'GET',
        headers,
      });

      const webRes = await handleApiRequest(webReq, ['*'], prefix);
      res.statusCode = webRes.status;
      webRes.headers.forEach((val, key) => {
        res.setHeader(key, val);
      });
      const text = await webRes.text();
      res.end(text);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Internal server error',
        }),
      );
    }
  };
}

function keywordResearchProxyPlugin(): Plugin {
  return {
    name: 'keyword-research-proxy',
    configureServer(server) {
      server.middlewares.use(createProxyMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createProxyMiddleware());
    },
  };
}

export default defineConfig({
  plugins: [keywordResearchProxyPlugin()],
  server: {
    port: 5173,
  },
});

