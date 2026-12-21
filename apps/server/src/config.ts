import 'dotenv/config';
import { resolve } from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 11470),
  host: process.env.HOST ?? '0.0.0.0',
  tmdbKey: process.env.TMDB_API_KEY ?? '',
  tmdbRegion: (process.env.TMDB_REGION ?? 'KE').toUpperCase(),
  cacheDir: resolve(process.env.CACHE_DIR ?? './.moto-cache'),
  cacheMaxBytes: Number(process.env.CACHE_MAX_GB ?? 20) * 1024 ** 3,
  /** Folder with the built web app, served at "/". */
  webDir: process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : resolve(import.meta.dirname, '../../web/dist'),
  /** Public URL used when built-in addons refer to themselves. */
  publicUrl: process.env.PUBLIC_URL ?? '',
};
