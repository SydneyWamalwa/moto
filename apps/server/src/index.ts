import './util/errlog.js';
import { randomBytes } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import { addonRequestHandler } from '@moto/addon-sdk';
import { config } from './config.js';
import { discoverSource } from './addons/discover.js';
import { torrentRouter } from './torrent/routes.js';
import { castRouter } from './cast/routes.js';
import { stremioRouter } from './stremio.js';
import { hlsRouter } from './live/hlsProxy.js';
import { imageRouter } from './util/imageProxy.js';
import { ratingsRouter } from './ratings/routes.js';
import { subtitlesRouter } from './subtitles/routes.js';
import { openDb } from './social/db.js';
import { socialRouter } from './social/routes.js';
import { adminRouter } from './admin/routes.js';
import { addonProxyRouter } from './util/addonProxy.js';
import { officialAddons } from './addons/registry.js';


const RELEASES = 'https://github.com/SydneyWamalwa/moto/releases/latest';
let releaseCache: { at: number; assets: { name: string; browser_download_url: string }[] } | null = null;
/** Download link of the latest release's file matching `pattern`; the releases page if it can't tell. */
async function latestAsset(pattern: RegExp): Promise<string> {
  try {
    if (!releaseCache || Date.now() - releaseCache.at > 10 * 60_000) {
      const r = await fetch('https://api.github.com/repos/SydneyWamalwa/moto/releases/latest', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ember-server' }, signal: AbortSignal.timeout(8000) });
      if (r.ok) releaseCache = { at: Date.now(), assets: (await r.json()).assets ?? [] };
    }
    const hit = releaseCache?.assets.find((a) => pattern.test(a.name) && !a.name.endsWith('.blockmap'));
    if (hit) return hit.browser_download_url;
  } catch { /* GitHub unreachable: fall back to the releases page */ }
  return RELEASES;
}

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Ember moved: send everything (old apps, old links) to the new address, path and all
  const moved = process.env.REDIRECT_TO?.replace(/\/+$/, '');
  if (moved) {
    app.get('/api/health', (_req, res) => res.json({ name: 'Moto', moved }));
    app.use((req, res) => res.redirect(301, moved + req.originalUrl));
    return app;
  }
  // An Ember server on someone's own computer is called from the hosted site (https://…onrender.com).
  // Chrome only allows a public page to reach a local server if the preflight says so.
  app.use((req, res, next) => {
    if (req.method === 'OPTIONS' && req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
    next();
  });
  app.use(cors({ exposedHeaders: ['Content-Range', 'Content-Length', 'Accept-Ranges'] }));
  // Never compress media: it adds latency and breaks range requests.
  app.use(compression({ filter: (req, res) => !/^\/api\/(torrent|hls)/.test(req.path) && compression.filter(req, res) }));
  const smallJson = express.json({ limit: '2mb' }); // .torrent files can be large-ish
  // synced libraries can be bigger; that route parses its own body
  app.use((req, res, next) => (req.path === '/api/social/data' ? next() : smallJson(req, res, next)));

  const socialDb = config.socialEnabled ? await openDb({ url: config.socialDbUrl, authToken: config.socialDbToken, file: config.socialDb }) : null;

  app.get('/api/health', (_req, res) => {
    res.json({
      name: 'Ember',
      version: '0.1.0',
      tmdb: Boolean(config.tmdbKey),
      trakt: Boolean(config.traktClientId),
      catalogs: discoverSource,
      omdb: Boolean(config.omdbKey),
      social: Boolean(socialDb),
      socialStorage: socialDb ? (socialDb.remote ? 'cloud' : 'local') : null,
      region: config.tmdbRegion,
      addons: Object.keys(officialAddons).map((slug) => ({ slug, path: `/addons/${slug}/manifest.json`, name: officialAddons[slug].manifest.name })),
    });
  });

  // Connection test for the player: a fixed block of incompressible bytes, never cached
  const speedBlock = randomBytes(1024 * 1024);
  app.get('/api/speed', (req, res) => {
    const size = Math.min(speedBlock.length, Math.max(16 * 1024, Number(req.query.bytes) || 256 * 1024));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.end(speedBlock.subarray(0, size));
  });
  app.use('/api/torrent', torrentRouter);
  app.use('/api/cast', castRouter);
  app.use('/api/stremio', stremioRouter);
  app.use('/api/hls', hlsRouter);
  app.use('/api/img', imageRouter);
  app.use('/api/ratings', ratingsRouter);
  app.use('/api/subtitles', subtitlesRouter);
  app.use('/api/admin', adminRouter(socialDb));
  app.use('/api/addon', addonProxyRouter);
  // Short links for typing on a TV remote (e.g. in the Downloader app): the latest Android/TV app and Windows installer
  // The file names come from the latest release itself (releases before the rename say Moto-…)
  app.get(['/tv', '/apk'], async (_req, res) => res.redirect(302, await latestAsset(/\.apk$/i)));
  app.get('/windows', async (_req, res) => res.redirect(302, await latestAsset(/\.exe$/i)));
  if (socialDb) app.use('/api/social', socialRouter(socialDb));
  else app.use('/api/social', (_req, res) => res.status(501).json({ error: 'Ember Social is not enabled on this server' }));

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

export async function start(port = config.port): Promise<Server> {
  const app = await createApp();
  return new Promise((resolve) => {
    const server = app.listen(port, config.host, () => {
      console.log(`\n  🔴 Ember streaming server  →  http://localhost:${port}`);
      if (discoverSource === 'trakt') console.log('  ✓  Ember Discover catalogs: Trakt');
      else if (!discoverSource) console.log('  ⚠  No TRAKT_CLIENT_ID or TMDB_API_KEY: Ember Discover catalogs are off (Cinemeta still works). Get a free Trakt Client ID at https://trakt.tv/oauth/applications/new');
      keepAwake();
      resolve(server);
    });
  });
}

/**
 * Render's free plan puts a server to sleep after 15 minutes without visitors; the next visitor
 * then waits ~1 minute, and anyone watching when it went down lost their film. The server visits
 * its own public address every 10 minutes, which counts as a visit, so it never goes idle.
 * (One always-on free service uses ~744 of the 750 free hours a month.) KEEP_AWAKE=off disables it.
 */
function keepAwake() {
  const url = process.env.KEEP_AWAKE_URL ?? process.env.RENDER_EXTERNAL_URL;
  if (!url || process.env.KEEP_AWAKE === 'off') return;
  const ping = () => fetch(`${url.replace(/\/+$/, '')}/api/health?keepawake=1`, { signal: AbortSignal.timeout(30_000) }).catch(() => {});
  setInterval(ping, 10 * 60_000).unref();
  console.log(`  ✓  Keeping ${url} awake (a visit every 10 minutes)`);
}

// Run directly (not when imported by the desktop app)
// (compare file paths, not URLs: on Windows argv is C:\... while import.meta.url is file:///C:/...)
const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry === fileURLToPath(import.meta.url) || entry.endsWith('index.ts')) void start();
