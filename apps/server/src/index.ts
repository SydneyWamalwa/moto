import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { addonRequestHandler } from '@moto/addon-sdk';
import { config } from './config.js';
import { torrentRouter } from './torrent/routes.js';
import { hlsRouter } from './live/hlsProxy.js';
import { imageRouter } from './util/imageProxy.js';
import { officialAddons } from './addons/registry.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ exposedHeaders: ['Content-Range', 'Content-Length', 'Accept-Ranges'] }));
  // Never compress media: it adds latency and breaks range requests.
  app.use(compression({ filter: (req, res) => !/^\/api\/(torrent|hls)/.test(req.path) && compression.filter(req, res) }));
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      name: 'Moto',
      version: '0.1.0',
      tmdb: Boolean(config.tmdbKey),
      region: config.tmdbRegion,
      addons: Object.keys(officialAddons).map((slug) => ({ slug, path: `/addons/${slug}/manifest.json`, name: officialAddons[slug].manifest.name })),
    });
  });

  app.use('/api/torrent', torrentRouter);
  app.use('/api/hls', hlsRouter);
  app.use('/api/img', imageRouter);

  for (const [slug, addon] of Object.entries(officialAddons)) {
    const handler = addonRequestHandler(addon);
    app.use(`/addons/${slug}`, (req, res) => void handler(req, res, req.path));
  }

  if (existsSync(config.webDir)) {
    app.use(express.static(config.webDir, { maxAge: '1h', index: false }));
    app.get(/^\/(?!api|addons).*/, (_req, res) => res.sendFile(join(config.webDir, 'index.html')));
  }
  return app;
}

export function start(port = config.port): Promise<Server> {
  return new Promise((resolve) => {
    const server = createApp().listen(port, config.host, () => {
      console.log(`\n  🔴 Moto streaming server  →  http://localhost:${port}`);
      if (!config.tmdbKey) console.log('  ⚠  TMDB_API_KEY not set: Moto Discover catalogs are disabled (Cinemeta still works).');
      resolve(server);
    });
  });
}

// Run directly (not when imported by the desktop app)
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('index.ts')) void start();
