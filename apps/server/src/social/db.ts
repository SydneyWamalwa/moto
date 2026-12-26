import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createClient, type Client, type InValue } from '@libsql/client';

/**
 * Database for Ember Social. One small async interface over libSQL, which is SQLite either
 *  - in a local file (desktop app, self-hosting), or
 *  - in the cloud on Turso (free plan), so accounts survive restarts on hosts like Render's free plan.
 */
export interface DB {
  get<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...args: InValue[]): Promise<T[]>;
  run(sql: string, ...args: InValue[]): Promise<{ lastInsertRowid: number; changes: number }>;
  readonly remote: boolean;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '🦁',
  color TEXT NOT NULL DEFAULT '#e5091f',
  bio TEXT NOT NULL DEFAULT '',
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  -- 'everyone' | 'followers' | 'private'
  visibility TEXT NOT NULL DEFAULT 'everyone',
  share_now INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS user_data (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee_id);
-- Watch time per user, title and day (same shape as the app's Replay log)
CREATE TABLE IF NOT EXISTS activity (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  day TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  poster TEXT,
  background TEXT,
  episode_label TEXT,
  seconds INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id, day)
);
CREATE INDEX IF NOT EXISTS activity_day ON activity(day);
CREATE INDEX IF NOT EXISTS activity_user_updated ON activity(user_id, updated_at);
-- What each user is playing right now (heartbeat every ~30 s)
CREATE TABLE IF NOT EXISTS now_playing (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  poster TEXT,
  background TEXT,
  episode_label TEXT,
  position REAL NOT NULL DEFAULT 0,
  duration REAL NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

function wrap(client: Client, remote: boolean): DB {
  // Turso is reached over the network: retry brief connection drops (e.g. after the free server wakes up)
  const transient = (e: unknown) => /fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|socket hang up|network|timed? ?out/i.test(String((e as Error)?.message ?? e) + String((e as { cause?: Error })?.cause?.message ?? ''));
  const exec = async (sql: string, args: InValue[]) => {
    for (let attempt = 0; ; attempt++) {
      try { return await client.execute({ sql, args }); } catch (e) {
        if (!remote || attempt >= 2 || !transient(e)) throw e;
        await new Promise((r) => setTimeout(r, 300 * 3 ** attempt));
      }
    }
  };
  const rows = <T>(rs: Awaited<ReturnType<typeof exec>>) => rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])) as T);
  return {
    remote,
    async get(sql, ...args) { return rows<any>(await exec(sql, args))[0]; },
    async all(sql, ...args) { return rows<any>(await exec(sql, args)); },
    async run(sql, ...args) {
      const rs = await exec(sql, args);
      return { lastInsertRowid: Number(rs.lastInsertRowid ?? 0), changes: rs.rowsAffected };
    },
  };
}

/**
 * Opens the social database: Turso when `url` is a libsql:// (or https://) URL, otherwise a local file.
 * Returns null if it can't be opened, which turns Ember Social off instead of crashing the server.
 */
export async function openDb(target: { url?: string; authToken?: string; file: string }): Promise<DB | null> {
  const remote = Boolean(target.url && /^(libsql|https?|wss?):/i.test(target.url));
  try {
    let client: Client;
    if (remote) {
      client = createClient({ url: target.url!, authToken: target.authToken || undefined });
    } else {
      const file = resolve(target.file);
      mkdirSync(dirname(file), { recursive: true });
      client = createClient({ url: `file:${file}` });
      await client.execute('PRAGMA journal_mode = WAL');
    }
    await client.executeMultiple(SCHEMA);
    console.log(`  ✓  Ember Social database: ${remote ? `Turso (${new URL(target.url!).host})` : target.file}`);
    return wrap(client, remote);
  } catch (e) {
    console.warn(`[social] disabled: could not open the ${remote ? 'Turso' : 'local'} database.`, (e as Error).message);
    return null;
  }
}
