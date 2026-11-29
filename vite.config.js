import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In local dev, serve /api/* from the same handlers Vercel uses (with in-memory storage).
function devApi() {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const url = new URL(req.url, 'http://x');
        const mod = await server.ssrLoadModule('/api' + url.pathname.slice(4) + '.js');
        let body = '';
        for await (const chunk of req) body += chunk;
        const vreq = { method: req.method, body: body ? JSON.parse(body) : {}, query: Object.fromEntries(url.searchParams) };
        const vres = {
          status(c) { res.statusCode = c; return this; },
          setHeader: (k, v) => res.setHeader(k, v),
          json(o) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); },
          send(b) { res.end(b); },
          end() { res.end(); },
        };
        await mod.default(vreq, vres);
      });
    },
  };
}

export default defineConfig({ plugins: [react(), devApi()] });
