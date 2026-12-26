import 'dotenv/config';
import { resolve } from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 11470),
  host: process.env.HOST ?? '0.0.0.0',
  tmdbKey: process.env.TMDB_API_KEY ?? '',
  /** Trakt "Client ID": instant and free at https://trakt.tv/oauth/applications/new. Used for catalogs when no TMDB key is set. */
  traktClientId: process.env.TRAKT_CLIENT_ID ?? '',
  traktApiUrl: (process.env.TRAKT_API_URL ?? 'https://api.trakt.tv').replace(/\/+$/, ''),
  /** Free key from https://www.omdbapi.com/apikey.aspx: IMDb, Rotten Tomatoes, Metacritic ratings and awards. */
  omdbKey: process.env.OMDB_API_KEY ?? '',
  /** SQLite file for Ember Social (accounts, follows, activity). Set SOCIAL=off to disable. */
  socialDb: process.env.SOCIAL_DB ?? './data/social.db',
  /** Turso database URL (libsql://…) + token: keeps accounts safe on hosts whose disk resets (e.g. Render free). */
  socialDbUrl: process.env.TURSO_DATABASE_URL ?? '',
  socialDbToken: process.env.TURSO_AUTH_TOKEN ?? '',
  socialEnabled: (process.env.SOCIAL ?? 'on') !== 'off',
  tmdbRegion: (process.env.TMDB_REGION ?? 'KE').toUpperCase(),
  cacheDir: resolve(process.env.CACHE_DIR ?? './.moto-cache'),
  cacheMaxBytes: Number(process.env.CACHE_MAX_GB ?? 20) * 1024 ** 3,
  /** Folder with the built web app, served at "/". */
  webDir: process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : resolve(import.meta.dirname, '../../web/dist'),
  /** ffmpeg / ffprobe binaries (the desktop app points these at its bundled copies). */
  ffmpeg: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobe: process.env.FFPROBE_PATH || 'ffprobe',
  /** Public URL used when built-in addons refer to themselves. */
  publicUrl: process.env.PUBLIC_URL ?? '',
};
