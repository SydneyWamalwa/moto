import express, { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DB } from './db.js';

/**
 * Ember Social: accounts, following, "watching now", activity and rankings.
 *
 * Privacy model
 *  - visibility 'everyone'  → anyone can see your activity on your profile
 *  - visibility 'followers' → only people who follow you
 *  - visibility 'private'   → nobody; you still count anonymously in global rankings
 *  - share_now = 0          → your "watching now" status is never shown
 */

const LIVE_MS = 90_000; // a heartbeat younger than this means "watching now"
const USERNAME = /^[a-z0-9_.]{3,24}$/i;
const MAX_TEXT = 200;

interface UserRow {
  id: number; username: string; display_name: string; avatar: string; color: string; bio: string;
  visibility: string; share_now: number; created_at: number; pass_hash: string; salt: string;
}
type Authed = Request & { user?: UserRow };

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const hashPassword = (pw: string, salt: string) => scryptSync(pw, salt, 64).toString('hex');
const clip = (s: unknown, n = MAX_TEXT) => (typeof s === 'string' ? s.slice(0, n) : undefined);
const isUrl = (s: unknown) => typeof s === 'string' && /^(https?:|data:image\/)/.test(s) && s.length < 4000 ? s : null;
const today = () => new Date().toISOString().slice(0, 10);

const publicUser = (u: UserRow) => ({ username: u.username, displayName: u.display_name, avatar: u.avatar, color: u.color, bio: u.bio });

/** Tiny fixed-window rate limiter for auth endpoints. */
function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; at: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const k = req.ip ?? 'x';
    const h = hits.get(k);
    const now = Date.now();
    if (!h || now - h.at > windowMs) hits.set(k, { n: 1, at: now });
    else if (++h.n > max) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
    next();
  };
}

/** Express 4 doesn't catch rejected promises: route them to the error handler instead of crashing. */
const h = (fn: (req: Authed, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { fn(req as Authed, res, next).catch(next); };

export function socialRouter(db: DB) {
  const r = Router();
  const q = {
    userByName: (u: string) => db.get<UserRow>('SELECT * FROM users WHERE username = ?', u),
    userBySession: (t: string) => db.get<UserRow>('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', t),
    isFollowing: async (a: number, b: number) => Boolean(await db.get('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?', a, b)),
    counts: (id: number) => db.get<{ followers: number; following: number }>(`SELECT (SELECT COUNT(*) FROM follows WHERE followee_id = ?) AS followers, (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following`, id, id),
    friendsOf: (id: number) => db.all<UserRow>('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ?', id),
  };

  const issue = async (userId: number) => {
    const token = randomBytes(32).toString('base64url');
    await db.run('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)', sha(token), userId, Date.now());
    return token;
  };

  const auth = (required: boolean) => h(async (req, res, next) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (token) req.user = await q.userBySession(sha(token));
    if (required && !req.user) return res.status(401).json({ error: 'Please sign in again.' });
    next();
  });

  /** Can `viewer` see `owner`'s activity? */
  const canSee = async (owner: UserRow, viewer?: UserRow) => {
    if (viewer && viewer.id === owner.id) return true;
    if (owner.visibility === 'everyone') return true;
    if (owner.visibility === 'followers' && viewer) return q.isFollowing(viewer.id, owner.id);
    return false;
  };

  const nowPlaying = async (userId: number) => {
    const row = await db.get('SELECT * FROM now_playing WHERE user_id = ? AND updated_at > ?', userId, Date.now() - LIVE_MS);
    return row ? { id: row.item_id, type: row.type, name: row.name, poster: row.poster, background: row.background, episodeLabel: row.episode_label, position: row.position, duration: row.duration, startedAt: row.started_at } : null;
  };
  const me = (u: UserRow) => ({ ...publicUser(u), visibility: u.visibility, shareNow: Boolean(u.share_now) });

  // ---------------- accounts ----------------
  r.post('/register', rateLimit(10, 60_000), h(async (req, res) => {
    const { username, password, displayName, avatar, color } = req.body ?? {};
    if (!USERNAME.test(username ?? '')) return res.status(400).json({ error: 'Usernames are 3–24 letters, numbers, dots or underscores.' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Use a password of at least 8 characters.' });
    if (await q.userByName(username)) return res.status(409).json({ error: 'That username is taken.' });
    const salt = randomBytes(16).toString('hex');
    try {
      await db.run('INSERT INTO users (username, display_name, avatar, color, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        username, clip(displayName, 40) || username, clip(avatar, 8) || '🦁', clip(color, 16) || '#e5091f', hashPassword(password, salt), salt, Date.now());
    } catch { return res.status(409).json({ error: 'That username is taken.' }); }
    const user = (await q.userByName(username))!;
    res.json({ token: await issue(user.id), user: me(user) });
  }));

  r.post('/login', rateLimit(10, 60_000), h(async (req, res) => {
    const { username, password } = req.body ?? {};
    const user = await q.userByName(String(username ?? ''));
    const ok = user && typeof password === 'string'
      && timingSafeEqual(Buffer.from(hashPassword(password, user.salt), 'hex'), Buffer.from(user.pass_hash, 'hex'));
    if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
    res.json({ token: await issue(user.id), user: me(user) });
  }));

  r.post('/logout', auth(true), h(async (req, res) => {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', sha(req.headers.authorization!.replace(/^Bearer\s+/i, '')));
    res.json({ ok: true });
  }));

  r.post('/password', auth(true), rateLimit(10, 60_000), h(async (req, res) => {
    const u = req.user!;
    const { current, next: pw } = req.body ?? {};
    if (typeof current !== 'string' || !timingSafeEqual(Buffer.from(hashPassword(current, u.salt), 'hex'), Buffer.from(u.pass_hash, 'hex')))
      return res.status(401).json({ error: 'Your current password is wrong.' });
    if (typeof pw !== 'string' || pw.length < 8) return res.status(400).json({ error: 'Use a password of at least 8 characters.' });
    const salt = randomBytes(16).toString('hex');
    await db.run('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?', hashPassword(pw, salt), salt, u.id);
    // sign out every other device
    await db.run('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?', u.id, sha(req.headers.authorization!.replace(/^Bearer\s+/i, '')));
    res.json({ ok: true });
  }));

  r.delete('/me', auth(true), rateLimit(5, 60_000), h(async (req, res) => {
    const u = req.user!;
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !timingSafeEqual(Buffer.from(hashPassword(password, u.salt), 'hex'), Buffer.from(u.pass_hash, 'hex')))
      return res.status(401).json({ error: 'Wrong password.' });
    for (const sql of ['DELETE FROM sessions WHERE user_id = ?', 'DELETE FROM follows WHERE follower_id = ?1 OR followee_id = ?1', 'DELETE FROM activity WHERE user_id = ?',
      'DELETE FROM now_playing WHERE user_id = ?', 'DELETE FROM user_data WHERE user_id = ?', 'DELETE FROM users WHERE id = ?']) await db.run(sql, u.id);
    res.json({ ok: true });
  }));

  // ---------------- your library, synced across devices ----------------
  r.get('/data', auth(true), h(async (req, res) => {
    const row = await db.get('SELECT data, updated_at FROM user_data WHERE user_id = ?', req.user!.id);
    res.json(row ? { data: JSON.parse(String(row.data)), updatedAt: Number(row.updated_at) } : { data: null, updatedAt: 0 });
  }));

  r.put('/data', express.json({ limit: '4mb' }), auth(true), h(async (req, res) => {
    const data = req.body?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ error: 'Nothing to save.' });
    const now = Date.now();
    await db.run('INSERT INTO user_data (user_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
      req.user!.id, JSON.stringify(data), now);
    res.json({ ok: true, updatedAt: now });
  }));

  r.get('/me', auth(true), h(async (req, res) => {
    const u = req.user!;
    res.json({ ...me(u), ...(await q.counts(u.id)) });
  }));

  r.patch('/me', auth(true), h(async (req, res) => {
    const u = req.user!;
    const b = req.body ?? {};
    const visibility = ['everyone', 'followers', 'private'].includes(b.visibility) ? b.visibility : u.visibility;
    await db.run('UPDATE users SET display_name = ?, avatar = ?, color = ?, bio = ?, visibility = ?, share_now = ? WHERE id = ?',
      clip(b.displayName, 40) || u.display_name, clip(b.avatar, 8) || u.avatar, clip(b.color, 16) || u.color,
      clip(b.bio, 160) ?? u.bio, visibility, b.shareNow === undefined ? u.share_now : b.shareNow ? 1 : 0, u.id);
    if (b.shareNow === false) await db.run('DELETE FROM now_playing WHERE user_id = ?', u.id);
    res.json({ ok: true });
  }));

  // ---------------- people ----------------
  const withFollowing = async (viewer: UserRow | undefined, rows: UserRow[]) =>
    Promise.all(rows.map(async (u) => ({ ...publicUser(u), isFollowing: viewer ? await q.isFollowing(viewer.id, u.id) : false })));

  r.get('/users', auth(false), h(async (req, res) => {
    const term = String(req.query.q ?? '').trim();
    const rows = term
      ? await db.all<UserRow>(`SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? ORDER BY username = ? DESC, created_at DESC LIMIT 30`, `%${term}%`, `%${term}%`, term)
      : await db.all<UserRow>(`SELECT u.* FROM users u LEFT JOIN follows f ON f.followee_id = u.id GROUP BY u.id ORDER BY COUNT(f.follower_id) DESC, u.created_at DESC LIMIT 30`);
    res.json(await withFollowing(req.user, rows.filter((u) => u.id !== req.user?.id)));
  }));

  r.get('/users/:username', auth(false), h(async (req, res) => {
    const u = await q.userByName(req.params.username);
    if (!u) return res.status(404).json({ error: 'User not found' });
    const visible = await canSee(u, req.user);
    const [recent, top, counts, isFollowing, followsYou, watchingNow] = await Promise.all([
      visible ? db.all(`SELECT item_id id, type, name, poster, background, MAX(episode_label) episodeLabel, SUM(seconds) seconds, MAX(updated_at) lastWatched
                        FROM activity WHERE user_id = ? GROUP BY item_id ORDER BY lastWatched DESC LIMIT 40`, u.id) : [],
      visible ? db.all(`SELECT item_id id, type, name, poster, SUM(seconds) seconds FROM activity WHERE user_id = ? AND day >= ? GROUP BY item_id ORDER BY seconds DESC LIMIT 10`,
        u.id, new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)) : [],
      q.counts(u.id),
      req.user ? q.isFollowing(req.user.id, u.id) : false,
      req.user ? q.isFollowing(u.id, req.user.id) : false,
      visible && u.share_now ? nowPlaying(u.id) : null,
    ]);
    res.json({ ...publicUser(u), ...counts, isMe: req.user?.id === u.id, isFollowing, followsYou, visible, watchingNow, recent, topThisMonth: top });
  }));

  r.post('/follow/:username', auth(true), h(async (req, res) => {
    const u = await q.userByName(req.params.username);
    if (!u || u.id === req.user!.id) return res.status(400).json({ error: 'Can’t follow that user' });
    await db.run('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)', req.user!.id, u.id, Date.now());
    res.json({ ok: true });
  }));
  r.delete('/follow/:username', auth(true), h(async (req, res) => {
    const u = await q.userByName(req.params.username);
    if (u) await db.run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', req.user!.id, u.id);
    res.json({ ok: true });
  }));
  const listFollows = (sql: string) => h(async (req, res) => {
    const u = await q.userByName(req.params.username);
    if (!u) return res.status(404).json({ error: 'User not found' });
    res.json(await withFollowing(req.user, await db.all<UserRow>(sql, u.id)));
  });
  r.get('/users/:username/followers', auth(false), listFollows('SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ? ORDER BY f.created_at DESC'));
  r.get('/users/:username/following', auth(false), listFollows('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? ORDER BY f.created_at DESC'));

  // ---------------- playback reporting ----------------
  r.post('/now', auth(true), h(async (req, res) => {
    const b = req.body ?? {};
    if (!req.user!.share_now || typeof b.id !== 'string') return res.json({ ok: true });
    const now = Date.now();
    const prev = await db.get<{ item_id: string; started_at: number }>('SELECT item_id, started_at FROM now_playing WHERE user_id = ?', req.user!.id);
    await db.run(`INSERT INTO now_playing (user_id, item_id, type, name, poster, background, episode_label, position, duration, started_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET item_id = excluded.item_id, type = excluded.type, name = excluded.name, poster = excluded.poster,
                  background = excluded.background, episode_label = excluded.episode_label, position = excluded.position,
                  duration = excluded.duration, started_at = excluded.started_at, updated_at = excluded.updated_at`,
      req.user!.id, clip(b.id, 300)!, clip(b.type, 20) ?? 'movie', clip(b.name) ?? '', isUrl(b.poster), isUrl(b.background), clip(b.episodeLabel) ?? null,
      Number(b.position) || 0, Number(b.duration) || 0, prev && prev.item_id === b.id ? prev.started_at : now, now);
    res.json({ ok: true });
  }));
  r.delete('/now', auth(true), h(async (req, res) => {
    await db.run('DELETE FROM now_playing WHERE user_id = ?', req.user!.id);
    res.json({ ok: true });
  }));

  r.post('/activity', auth(true), h(async (req, res) => {
    const b = req.body ?? {};
    const seconds = Math.min(3600, Math.max(0, Math.round(Number(b.seconds) || 0)));
    if (!seconds || typeof b.id !== 'string') return res.json({ ok: true });
    await db.run(`INSERT INTO activity (user_id, item_id, day, type, name, poster, background, episode_label, seconds, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, item_id, day) DO UPDATE SET seconds = seconds + excluded.seconds, updated_at = excluded.updated_at,
                  episode_label = COALESCE(excluded.episode_label, episode_label), poster = COALESCE(excluded.poster, poster)`,
      req.user!.id, clip(b.id, 300)!, today(), clip(b.type, 20) ?? 'movie', clip(b.name) ?? '', isUrl(b.poster), isUrl(b.background), clip(b.episodeLabel) ?? null, seconds, Date.now());
    res.json({ ok: true });
  }));

  // ---------------- feed & rankings ----------------
  const visibleFriends = async (viewer: UserRow) => {
    const friends = await q.friendsOf(viewer.id);
    const ok = await Promise.all(friends.map((f) => canSee(f, viewer)));
    return { friends, visible: friends.filter((_, i) => ok[i]) };
  };

  r.get('/feed', auth(true), h(async (req, res) => {
    const me = req.user!;
    const { friends, visible } = await visibleFriends(me);
    const playing = await Promise.all(visible.filter((f) => f.share_now).map(async (f) => ({ user: publicUser(f), item: await nowPlaying(f.id) })));
    const watchingNow = playing.filter((x) => x.item);
    const ids = visible.map((f) => f.id);
    const recent = ids.length
      ? (await db.all<Record<string, number | string>>(`SELECT a.user_id uid, a.item_id id, a.type, a.name, a.poster, a.background, a.episode_label episodeLabel, SUM(a.seconds) seconds, MAX(a.updated_at) at
                     FROM activity a WHERE a.user_id IN (${ids.map(() => '?').join(',')}) AND a.updated_at > ?
                     GROUP BY a.user_id, a.item_id ORDER BY at DESC LIMIT 80`, ...ids, Date.now() - 30 * 864e5))
        .map(({ uid, ...item }) => ({ user: publicUser(visible.find((f) => f.id === Number(uid))!), item }))
      : [];
    res.json({ following: friends.length, watchingNow, recent });
  }));

  /**
   * Most-watched titles. scope=friends → you + people you follow (respecting privacy);
   * scope=global → all users, aggregated anonymously.
   */
  r.get('/trending', auth(false), h(async (req, res) => {
    const scope = req.query.scope === 'friends' ? 'friends' : 'global';
    const days = { day: 1, week: 7, month: 30, year: 365 }[String(req.query.period)] ?? 7;
    const type = ['movie', 'series', 'tv'].includes(String(req.query.type)) ? String(req.query.type) : null;
    const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
    let userFilter = '';
    const args: (string | number)[] = [since];
    let circle: number[] = [];
    if (scope === 'friends') {
      if (!req.user) return res.status(401).json({ error: 'Sign in to see your friends’ rankings.' });
      circle = [req.user.id, ...(await visibleFriends(req.user)).visible.map((f) => f.id)];
      userFilter = `AND a.user_id IN (${circle.map(() => '?').join(',')})`;
      args.push(...circle);
    }
    if (type) { userFilter += ' AND a.type = ?'; args.push(type); }
    const rows = await db.all(`SELECT a.item_id id, a.type, MAX(a.name) name, MAX(a.poster) poster, MAX(a.background) background,
                                    COUNT(DISTINCT a.user_id) viewers, SUM(a.seconds) seconds
                             FROM activity a WHERE a.day >= ? ${userFilter}
                             GROUP BY a.item_id HAVING SUM(a.seconds) >= 60
                             ORDER BY viewers DESC, seconds DESC LIMIT 50`, ...args);

    // Who in your circle watched each title (friends scope only)
    let watchers: Record<string, unknown[]> = {};
    if (scope === 'friends' && rows.length) {
      const w = await db.all<Record<string, string>>(`SELECT a.item_id id, u.username, u.display_name, u.avatar, u.color FROM activity a JOIN users u ON u.id = a.user_id
                            WHERE a.day >= ? AND a.user_id IN (${circle.map(() => '?').join(',')}) GROUP BY a.item_id, a.user_id`, since, ...circle);
      watchers = w.reduce<Record<string, unknown[]>>((m, x) => {
        (m[x.id] ??= []).push({ username: x.username, displayName: x.display_name, avatar: x.avatar, color: x.color });
        return m;
      }, {});
    }
    const live = await db.all<{ id: string; n: number }>(`SELECT item_id id, COUNT(*) n FROM now_playing WHERE updated_at > ? GROUP BY item_id`, Date.now() - LIVE_MS);
    const liveBy = new Map(live.map((l) => [l.id, Number(l.n)]));
    res.json(rows.map((r, i) => ({ rank: i + 1, ...r, minutes: Math.round(Number(r.seconds) / 60), watchingNow: scope === 'global' ? liveBy.get(String(r.id)) ?? 0 : undefined, watchers: watchers[String(r.id)] })));
  }));

  // Database hiccups (e.g. the cloud database is briefly unreachable) → a clean 503, not a crash.
  r.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    console.error(`[social] ${req.method} ${req.path} failed: ${err.message}${cause ? ` (${cause.code ?? cause.message})` : ''}`);
    res.status(503).json({ error: 'Ember Social is having trouble reaching its database. Try again in a moment.' });
  });

  return r;
}
