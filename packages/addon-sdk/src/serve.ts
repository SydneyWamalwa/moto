import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Addon } from './builder.js';

/** Node request handler for an addon. Mount it anywhere (plain http, express, etc.). */
export function addonRequestHandler(addon: Addon) {
  return async (req: IncomingMessage, res: ServerResponse, path = req.url ?? '/') => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const p = path.split('?')[0];
    const result = await addon.handle(p === '/' ? '/manifest.json' : p);
    res.statusCode = result.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (result.cacheMaxAge) res.setHeader('Cache-Control', `public, max-age=${result.cacheMaxAge}`);
    res.end(JSON.stringify(result.body));
  };
}

/** Run an addon as a standalone HTTP server, e.g. for publishing a community addon. */
export function serveHTTP(addon: Addon, { port = 7000 } = {}) {
  const handler = addonRequestHandler(addon);
  const server = createServer((req, res) => void handler(req, res));
  server.listen(port, () => {
    console.log(`Addon "${addon.manifest.name}" running at http://127.0.0.1:${port}/manifest.json`);
  });
  return server;
}
