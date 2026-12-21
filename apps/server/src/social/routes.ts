import { Router, type Request, type Response, type NextFunction } from 'express';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DB } from './db.js';

/**
 * Moto Social: accounts, following, "watching now", activity and rankings.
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

export function socialRouter(db: DB) {
  const r = Router();
  const q = {
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    userBySession: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'),
    insertUser: db.prepare('INSERT INTO users (username, display_name, avatar, color, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    isFollowing: db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?'),
    counts: db.prepare(`SELECT (SELECT COUNT(*) FROM follows WHERE followee_id = ?) AS followers, (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following`),
  };

  const issue = (userId: number) => {
    const token = randomBytes(32).toString('base64url');
    q.insertSession.run(sha(token), userId, Date.now());
    return token;
  };

  const auth = (required: boolean) => (req: Authed, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (token) req.user = q.userBySession.get(sha(token)) as UserRow | undefined;
    if (required && !req.user) return res.status(401).json({ error: 'Sign in to Moto Social first.' });
    next();
  };

  /** Can `viewer` see `owner`'s activity? */
  const canSee = (owner: UserRow, viewer?: UserRow) => {
    if (viewer && viewer.id === owner.id) return true;
    if (owner.visibility === 'everyone') return true;
    if (owner.visibility === 'followers' && viewer) return Boolean(q.isFollowing.get(viewer.id, owner.id));
    return false;
  };

  const nowPlaying = (userId: number) => {
    const row = db.prepare('SELECT * FROM now_playing WHERE user_id = ? AND updated_at > ?').get(userId, Date.now() - LIVE_MS) as Record<string, unknown> | undefined;
    return row ? { id: row.item_id, type: row.type, name: row.name, poster: row.poster, background: row.background, episodeLabel: row.episode_label, position: row.position, duration: row.duration, startedAt: row.started_at } : null;
  };

  // ---------------- accounts ----------------
  r.post('/register', rateLimit(10, 60_000), (req, res) => {
    const { username, password, displayName, avatar, color } = req.body ?? {};
    if (!USERNAME.test(username ?? '')) return res.status(400).json({ error: 'Usernames are 3–24 letters, numbers, dots or underscores.' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Use a password of at least 8 characters.' });
    if (q.userByName.get(username)) return res.status(409).json({ error: 'That username is taken.' });
    const salt = randomBytes(16).toString('hex');
    const info = q.insertUser.run(username, clip(displayName, 40) || username, clip(avatar, 8) || '🦁', clip(color, 16) || '#e5091f', hashPassword(password, salt), salt, Date.now());
    const user = q.userByName.get(username) as unknown as UserRow;
    res.json({ token: issue(Number(info.lastInsertRowid)), user: { ...publicUser(user), visibility: user.visibility, shareNow: Boolean(user.share_now) } });
  });

  r.post('/login', rateLimit(10, 60_000), (req, res) => {
    const { username, password } = req.body ?? {};
    const user = q.userByName.get(String(username ?? '')) as UserRow | undefined;
    const ok = user && typeof password === 'string'
      && timingSafeEqual(Buffer.from(hashPassword(password, user.salt), 'hex'), Buffer.from(user.pass_hash, 'hex'));
    if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
    res.json({ token: issue(user.id), user: { ...publicUser(user), visibility: user.visibility, shareNow: Boolean(user.share_now) } });
  });

  r.post('/logout', auth(true), (req, res) => {
    q.deleteSession.run(sha(req.headers.authorization!.replace(/^Bearer\s+/i, '')));
    res.json({ ok: true });
  });

  r.get('/me', auth(true), (req: Authed, res) => {
    const u = req.user!;
    res.json({ ...publicUser(u), visibility: u.visibility, shareNow: Boolean(u.share_now), ...(q.counts.get(u.id, u.id) as object) });
  });

  r.patch('/me', auth(true), (req: Authed, res) => {
    const u = req.user!;
    const b = req.body ?? {};
    const visibility = ['everyone', 'followers', 'private'].includes(b.visibility) ? b.visibility : u.visibility;
    db.prepare('UPDATE users SET display_name = ?, avatar = ?, color = ?, bio = ?, visibility = ?, share_now = ? WHERE id = ?').run(
      clip(b.displayName, 40) || u.display_name, clip(b.avatar, 8) || u.avatar, clip(b.color, 16) || u.color,
      clip(b.bio, 160) ?? u.bio, visibility, b.shareNow === undefined ? u.share_now : b.shareNow ? 1 : 0, u.id,
    );
    if (b.shareNow === false) db.prepare('DELETE FROM now_playing WHERE user_id = ?').run(u.id);
    res.json({ ok: true });
  });

  // ---------------- people ----------------
  r.get('/users', auth(false), (req: Authed, res) => {
    const term = String(req.query.q ?? '').trim();
    const rows = (term
      ? db.prepare(`SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? ORDER BY username = ? DESC, created_at DESC LIMIT 30`).all(`%${term}%`, `%${term}%`, term)
      : db.prepare(`SELECT u.* FROM users u LEFT JOIN follows f ON f.followee_id = u.id GROUP BY u.id ORDER BY COUNT(f.follower_id) DESC, u.created_at DESC LIMIT 30`).all()) as unknown as UserRow[];
    res.json(rows.filter((u) => u.id !== req.user?.id).map((u) => ({ ...publicUser(u), isFollowing: req.user ? Boolean(q.isFollowing.get(req.user.id, u.id)) : false })));
  });

  r.get('/users/:username', auth(false), (req: Authed, res) => {
    const u = q.userByName.get(req.params.username) as UserRow | undefined;
    if (!u) return res.status(404).json({ error: 'User not found' });
    const visible = canSee(u, req.user);
    const recent = visible
      ? db.prepare(`SELECT item_id id, type, name, poster, background, MAX(episode_label) episodeLabel, SUM(seconds) seconds, MAX(updated_at) lastWatched
                    FROM activity WHERE user_id = ? GROUP BY item_id ORDER BY lastWatched DESC LIMIT 40`).all(u.id)
      : [];
    const top = visible
      ? db.prepare(`SELECT item_id id, type, name, poster, SUM(seconds) seconds FROM activity WHERE user_id = ? AND day >= ? GROUP BY item_id ORDER BY seconds DESC LIMIT 10`).all(u.id, new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10))
      : [];
    res.json({
      ...publicUser(u),
      ...(q.counts.get(u.id, u.id) as object),
      isMe: req.user?.id === u.id,
      isFollowing: req.user ? Boolean(q.isFollowing.get(req.user.id, u.id)) : false,
      followsYou: req.user ? Boolean(q.isFollowing.get(u.id, req.user.id)) : false,
      visible,
      watchingNow: visible && u.share_now ? nowPlaying(u.id) : null,
      recent,
      topThisMonth: top,
    });
  });

  r.post('/follow/:username', auth(true), (req: Authed, res) => {
    const u = q.userByName.get(req.params.username) as UserRow | undefined;
    if (!u || u.id === req.user!.id) return res.status(400).json({ error: 'Can’t follow that user' });
    db.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').run(req.user!.id, u.id, Date.now());
    res.json({ ok: true });
  });
  r.delete('/follow/:username', auth(true), (req: Authed, res) => {
    const u = q.userByName.get(req.params.username) as UserRow | undefined;
    if (u) db.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(req.user!.id, u.id);
    res.json({ ok: true });
  });
  const listFollows = (sql: string) => (req: Authed, res: Response) => {
    const u = q.userByName.get(req.params.username) as UserRow | undefined;
    if (!u) return res.status(404).json({ error: 'User not found' });
    const rows = db.prepare(sql).all(u.id) as unknown as UserRow[];
    res.json(rows.map((x) => ({ ...publicUser(x), isFollowing: req.user ? Boolean(q.isFollowing.get(req.user.id, x.id)) : false })));
  };
  r.get('/users/:username/followers', auth(false), listFollows('SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.followee_id = ? ORDER BY f.created_at DESC'));
  r.get('/users/:username/following', auth(false), listFollows('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ? ORDER BY f.created_at DESC'));

  // ---------------- playback reporting ----------------
  r.post('/now', auth(true), (req: Authed, res) => {
    const b = req.body ?? {};
    if (!req.user!.share_now || typeof b.id !== 'string') return res.json({ ok: true });
    const now = Date.now();
    const prev = db.prepare('SELECT item_id, started_at FROM now_playing WHERE user_id = ?').get(req.user!.id) as { item_id: string; started_at: number } | undefined;
    db.prepare(`INSERT INTO now_playing (user_id, item_id, type, name, poster, background, episode_label, position, duration, started_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET item_id = excluded.item_id, type = excluded.type, name = excluded.name, poster = excluded.poster,
                  background = excluded.background, episode_label = excluded.episode_label, position = excluded.position,
                  duration = excluded.duration, started_at = excluded.started_at, updated_at = excluded.updated_at`).run(
      req.user!.id, clip(b.id, 300)!, clip(b.type, 20) ?? 'movie', clip(b.name)!, isUrl(b.poster), isUrl(b.background), clip(b.episodeLabel) ?? null,
      Number(b.position) || 0, Number(b.duration) || 0, prev && prev.item_id === b.id ? prev.started_at : now, now,
    );
    res.json({ ok: true });
  });
  r.delete('/now', auth(true), (req: Authed, res) => {
    db.prepare('DELETE FROM now_playing WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  r.post('/activity', auth(true), (req: Authed, res) => {
    const b = req.body ?? {};
    const seconds = Math.min(3600, Math.max(0, Math.round(Number(b.seconds) || 0)));
    if (!seconds || typeof b.id !== 'string') return res.json({ ok: true });
    db.prepare(`INSERT INTO activity (user_id, item_id, day, type, name, poster, background, episode_label, seconds, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, item_id, day) DO UPDATE SET seconds = seconds + excluded.seconds, updated_at = excluded.updated_at,
                  episode_label = COALESCE(excluded.episode_label, episode_label), poster = COALESCE(excluded.poster, poster)`).run(
      req.user!.id, clip(b.id, 300)!, today(), clip(b.type, 20) ?? 'movie', clip(b.name)!, isUrl(b.poster), isUrl(b.background), clip(b.episodeLabel) ?? null, seconds, Date.now(),
    );
    res.json({ ok: true });
  });

  // ---------------- feed & rankings ----------------
  r.get('/feed', auth(true), (req: Authed, res) => {
    const me = req.user!;
    const friends = db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ?').all(me.id) as unknown as UserRow[];
    const visible = friends.filter((f) => canSee(f, me));
    const watchingNow = visible.filter((f) => f.share_now).map((f) => ({ user: publicUser(f), item: nowPlaying(f.id) })).filter((x) => x.item);
    const ids = visible.map((f) => f.id);
    const recent = ids.length
      ? (db.prepare(`SELECT a.user_id uid, a.item_id id, a.type, a.name, a.poster, a.background, a.episode_label episodeLabel, SUM(a.seconds) seconds, MAX(a.updated_at) at
                     FROM activity a WHERE a.user_id IN (${ids.map(() => '?').join(',')}) AND a.updated_at > ?
                     GROUP BY a.user_id, a.item_id ORDER BY at DESC LIMIT 80`).all(...ids, Date.now() - 30 * 864e5) as Record<string, number | string>[])
        .map(({ uid, ...item }) => ({ user: publicUser(visible.find((f) => f.id === uid)!), item }))
      : [];
    res.json({ following: friends.length, watchingNow, recent });
  });

  /**
   * Most-watched titles. scope=friends → you + people you follow (respecting privacy);
   * scope=global → all users, aggregated anonymously.
   */
  r.get('/trending', auth(false), (req: Authed, res) => {
    const scope = req.query.scope === 'friends' ? 'friends' : 'global';
    const days = { day: 1, week: 7, month: 30, year: 365 }[String(req.query.period)] ?? 7;
    const type = ['movie', 'series', 'tv'].includes(String(req.query.type)) ? String(req.query.type) : null;
    const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
    let userFilter = '';
    const args: (string | number)[] = [since];
    if (scope === 'friends') {
      if (!req.user) return res.status(401).json({ error: 'Sign in to see your friends’ rankings.' });
      const friends = (db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee_id WHERE f.follower_id = ?').all(req.user.id) as unknown as UserRow[])
        .filter((f) => canSee(f, req.user));
      const ids = [req.user.id, ...friends.map((f) => f.id)];
      userFilter = `AND a.user_id IN (${ids.map(() => '?').join(',')})`;
      args.push(...ids);
    }
    if (type) { userFilter += ' AND a.type = ?'; args.push(type); }
    const rows = db.prepare(`SELECT a.item_id id, a.type, MAX(a.name) name, MAX(a.poster) poster, MAX(a.background) background,
                                    COUNT(DISTINCT a.user_id) viewers, SUM(a.seconds) seconds
                             FROM activity a WHERE a.day >= ? ${userFilter}
                             GROUP BY a.item_id HAVING SUM(a.seconds) >= 60
                             ORDER BY viewers DESC, seconds DESC LIMIT 50`).all(...args) as Record<string, unknown>[];

    // Who in your circle watched each title (friends scope only)
    let watchers: Record<string, unknown[]> = {};
    if (scope === 'friends' && rows.length) {
      const ids = args.slice(1, type ? -1 : undefined) as number[];
      const w = db.prepare(`SELECT a.item_id id, u.username, u.display_name, u.avatar, u.color FROM activity a JOIN users u ON u.id = a.user_id
                            WHERE a.day >= ? AND a.user_id IN (${ids.map(() => '?').join(',')}) GROUP BY a.item_id, a.user_id`).all(since, ...ids) as Record<string, string>[];
      watchers = w.reduce<Record<string, unknown[]>>((m, x) => {
        (m[x.id] ??= []).push({ username: x.username, displayName: x.display_name, avatar: x.avatar, color: x.color });
        return m;
      }, {});
    }
    const live = db.prepare(`SELECT item_id id, COUNT(*) n FROM now_playing WHERE updated_at > ? GROUP BY item_id`).all(Date.now() - LIVE_MS) as { id: string; n: number }[];
    const liveBy = new Map(live.map((l) => [l.id, l.n]));
    res.json(rows.map((r, i) => ({ rank: i + 1, ...r, minutes: Math.round(Number(r.seconds) / 60), watchingNow: scope === 'global' ? liveBy.get(String(r.id)) ?? 0 : undefined, watchers: watchers[String(r.id)] })));
  });

  return r;
}
