import { Router, type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { cpus, loadavg, totalmem, freemem } from 'node:os';
import type { DB } from '../social/db.js';
import { config } from '../config.js';
import { engine } from '../torrent/engine.js';
import { recentErrors } from '../util/errlog.js';

/**
 * Admin dashboard API: who uses Ember, what they watch, and how the server and its upstreams are doing.
 *
 * Access: signed-in Ember accounts whose username is in ADMIN_USERS (comma-separated). If ADMIN_USERS
 * isn't set, only the very first account ever created is an admin.
 */
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const DAY = 86_400_000;
const LIVE_MS = 90_000;
const RELEASES = 'https://api.github.com/repos/SydneyWamalwa/moto/releases';
const TORRENTIO = 'https://torrentio.strem.fun/manifest.json';
const IPTV = 'https://iptv-org.github.io/api/countries.json';
const startedAt = Date.now();

const admins = () => (process.env.ADMIN_USERS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

async function timed(name: string, url: string, init?: RequestInit) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
    return { name, ok: r.ok, status: r.status, ms: Date.now() - t0 };
  } catch (e) {
    return { name, ok: false, status: 0, ms: Date.now() - t0, error: (e as Error).message };
  }
}

// upstream checks and GitHub numbers change slowly: cache them
let checksCache: { at: number; data: unknown } | null = null;
let ghCache: { at: number; data: unknown } | null = null;

export function adminRouter(db: DB | null) {
  const r = Router();

  const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!db) return res.status(501).json({ error: 'Accounts are off on this server (SOCIAL=off), so there is no admin sign-in.' });
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
      const user = token ? await db.get<{ id: number; username: string }>('SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', sha(token)) : undefined;
      if (!user) return res.status(401).json({ error: 'Sign in with an admin account.' });
      const list = admins();
      const ok = list.length ? list.includes(user.username.toLowerCase()) : (await db.get<{ id: number }>('SELECT MIN(id) AS id FROM users'))?.id === user.id;
      if (!ok) return res.status(403).json({ error: 'This account is not an admin.' });
      next();
    } catch (e) { next(e); }
  };

  r.get('/overview', requireAdmin, async (_req, res, next) => {
    try {
      const now = Date.now();
      const today = dayKey(now);
      const since = (days: number) => dayKey(now - days * DAY);
      const d = db!;

      const [totals, signups, recent, activeToday, active7, active30, watch, watchDaily, top, nowRows, follows] = await Promise.all([
        d.get<{ total: number; d1: number; d7: number; d30: number }>(
          'SELECT COUNT(*) AS total, SUM(created_at > ?) AS d1, SUM(created_at > ?) AS d7, SUM(created_at > ?) AS d30 FROM users', now - DAY, now - 7 * DAY, now - 30 * DAY),
        d.all<{ day: string; n: number }>(
          "SELECT strftime('%Y-%m-%d', created_at / 1000, 'unixepoch') AS day, COUNT(*) AS n FROM users WHERE created_at > ? GROUP BY day", now - 30 * DAY),
        d.all<{ username: string; display_name: string; avatar: string; created_at: number; last_seen: number | null; seconds: number | null }>(
          `SELECT u.username, u.display_name, u.avatar, u.created_at,
             (SELECT MAX(updated_at) FROM activity a WHERE a.user_id = u.id) AS last_seen,
             (SELECT SUM(seconds) FROM activity a WHERE a.user_id = u.id) AS seconds
           FROM users u ORDER BY u.created_at DESC LIMIT 25`),
        d.get<{ n: number }>('SELECT COUNT(DISTINCT user_id) AS n FROM activity WHERE day = ?', today),
        d.get<{ n: number }>('SELECT COUNT(DISTINCT user_id) AS n FROM activity WHERE day >= ?', since(6)),
        d.get<{ n: number }>('SELECT COUNT(DISTINCT user_id) AS n FROM activity WHERE day >= ?', since(29)),
        d.get<{ today: number; d7: number; d30: number; all: number }>(
          'SELECT SUM(CASE WHEN day = ? THEN seconds ELSE 0 END) AS today, SUM(CASE WHEN day >= ? THEN seconds ELSE 0 END) AS d7, SUM(CASE WHEN day >= ? THEN seconds ELSE 0 END) AS d30, SUM(seconds) AS "all" FROM activity',
          today, since(6), since(29)),
        d.all<{ day: string; seconds: number; users: number }>(
          'SELECT day, SUM(seconds) AS seconds, COUNT(DISTINCT user_id) AS users FROM activity WHERE day >= ? GROUP BY day', since(29)),
        d.all<{ item_id: string; type: string; name: string; poster: string | null; seconds: number; viewers: number }>(
          'SELECT item_id, type, MAX(name) AS name, MAX(poster) AS poster, SUM(seconds) AS seconds, COUNT(DISTINCT user_id) AS viewers FROM activity WHERE day >= ? GROUP BY item_id, type ORDER BY seconds DESC LIMIT 12',
          since(6)),
        d.all<{ username: string; avatar: string; name: string; type: string; episode_label: string | null; position: number; duration: number; started_at: number }>(
          'SELECT u.username, u.avatar, n.name, n.type, n.episode_label, n.position, n.duration, n.started_at FROM now_playing n JOIN users u ON u.id = n.user_id WHERE n.updated_at > ? ORDER BY n.started_at', now - LIVE_MS),
        d.get<{ n: number }>('SELECT COUNT(*) AS n FROM follows'),
      ]);

      // 30 days, oldest first, with zero days filled in
      const days = Array.from({ length: 30 }, (_, i) => dayKey(now - (29 - i) * DAY));
      const sMap = new Map(signups.map((s) => [s.day, Number(s.n)]));
      const wMap = new Map(watchDaily.map((w) => [w.day, w]));

      const mem = process.memoryUsage();
      res.json({
        generatedAt: now,
        admins: admins().length ? admins() : ['(first account)'],
        users: {
          total: Number(totals?.total ?? 0), new1: Number(totals?.d1 ?? 0), new7: Number(totals?.d7 ?? 0), new30: Number(totals?.d30 ?? 0),
          active1: Number(activeToday?.n ?? 0), active7: Number(active7?.n ?? 0), active30: Number(active30?.n ?? 0),
          follows: Number(follows?.n ?? 0),
          recent: recent.map((u) => ({ username: u.username, name: u.display_name, avatar: u.avatar, joined: u.created_at, lastSeen: u.last_seen, hours: Number(u.seconds ?? 0) / 3600 })),
        },
        watch: {
          hoursToday: Number(watch?.today ?? 0) / 3600, hours7: Number(watch?.d7 ?? 0) / 3600, hours30: Number(watch?.d30 ?? 0) / 3600, hoursAll: Number(watch?.all ?? 0) / 3600,
          daily: days.map((day) => ({ day, hours: Number(wMap.get(day)?.seconds ?? 0) / 3600, users: Number(wMap.get(day)?.users ?? 0), signups: sMap.get(day) ?? 0 })),
          top: top.map((t) => ({ id: t.item_id, type: t.type, name: t.name, poster: t.poster, hours: Number(t.seconds) / 3600, viewers: Number(t.viewers) })),
          now: nowRows.map((n) => ({ username: n.username, avatar: n.avatar, name: n.name, type: n.type, episode: n.episode_label, position: n.position, duration: n.duration, startedAt: n.started_at })),
        },
        server: {
          uptime: (now - startedAt) / 1000,
          node: process.version,
          commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null,
          memory: { rss: mem.rss, heapUsed: mem.heapUsed, systemTotal: totalmem(), systemFree: freemem() },
          load: loadavg(), cpus: cpus().length,
          catalogs: config.traktClientId ? 'trakt' : config.tmdbKey ? 'tmdb' : null,
          torrents: engine.list().map((t) => ({ name: t.name, peers: t.peers, down: t.downloadSpeed, up: t.uploadSpeed, progress: t.progress })),
          errors: recentErrors.slice(0, 30),
        },
      });
    } catch (e) { next(e); }
  });

  /** Upstream health (cached for a minute). */
  r.get('/checks', requireAdmin, async (_req, res) => {
    if (checksCache && Date.now() - checksCache.at < 60_000) return res.json(checksCache.data);
    const t0 = Date.now();
    const dbCheck = await db!.get('SELECT 1 AS ok').then(() => ({ name: 'Accounts database', ok: true, status: 200, ms: Date.now() - t0 }), (e: Error) => ({ name: 'Accounts database', ok: false, status: 0, ms: Date.now() - t0, error: e.message }));
    const checks = await Promise.all([
      timed('Torrentio (streams)', TORRENTIO),
      config.traktClientId
        ? timed('Trakt (catalogs)', `${config.traktApiUrl}/movies/trending?limit=1`, { headers: { 'trakt-api-key': config.traktClientId, 'trakt-api-version': '2' } })
        : Promise.resolve({ name: 'Trakt (catalogs)', ok: false, status: 0, ms: 0, error: 'No TRAKT_CLIENT_ID set' }),
      timed('Cinemeta (details)', 'https://v3-cinemeta.strem.io/manifest.json'),
      timed('Live TV index (iptv-org)', IPTV, { method: 'HEAD' }),
      timed('OpenSubtitles addon', 'https://opensubtitles-v3.strem.io/manifest.json'),
    ]);
    const data = { at: Date.now(), checks: [dbCheck, ...checks] };
    checksCache = { at: Date.now(), data };
    res.json(data);
  });

  /** App downloads from GitHub releases (cached for 10 minutes). */
  r.get('/downloads', requireAdmin, async (_req, res) => {
    if (ghCache && Date.now() - ghCache.at < 600_000) return res.json(ghCache.data);
    try {
      const rel = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'moto-admin' }, signal: AbortSignal.timeout(10_000) }).then((x) => x.json()) as
        { tag_name: string; published_at: string; assets: { name: string; download_count: number; size: number }[] }[];
      const data = {
        releases: rel.map((x) => ({ tag: x.tag_name, published: x.published_at, assets: x.assets.map((a) => ({ name: a.name, downloads: a.download_count, size: a.size })) })),
        totals: {
          windows: rel.flatMap((x) => x.assets).filter((a) => /\.exe$/i.test(a.name)).reduce((s, a) => s + a.download_count, 0),
          android: rel.flatMap((x) => x.assets).filter((a) => /\.apk$/i.test(a.name)).reduce((s, a) => s + a.download_count, 0),
        },
      };
      ghCache = { at: Date.now(), data };
      res.json(data);
    } catch (e) {
      res.status(502).json({ error: `Couldn't reach GitHub: ${(e as Error).message}` });
    }
  });

  return r;
}
