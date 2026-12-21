import { AddonBuilder, type Manifest, type Stream } from '@moto/addon-sdk';
import { TTLCache, fetchJson } from '../util/cache.js';

// ═════════════════════════════════════════════════════════════════════════════════════════
//  PUT YOUR ADDON HERE
// ═════════════════════════════════════════════════════════════════════════════════════════

/** The name users see on the Addons page and next to each stream. */
const ADDON_NAME = 'Torrentio';                          // ← REPLACE with your addon's name

/**
 * The addon's base link: its manifest URL without "/manifest.json".
 * If your addon has a configured link (e.g. https://host/<config>/manifest.json),
 * paste everything before "/manifest.json".
 */
const ADDON_URL = 'https://torrentio.strem.fun/manifest.json';         // ← REPLACE with your addon's link

// ═════════════════════════════════════════════════════════════════════════════════════════
//  Nothing below needs to change.
// ═════════════════════════════════════════════════════════════════════════════════════════

/**
 * Moto asks this addon for `/stream/{type}/{id}.json` whenever a movie or episode is opened.
 * It forwards the request to ADDON_URL and passes back whatever streams come back, in any
 * format: torrents (infoHash), .torrent URLs, direct files, HLS, YouTube or external links.
 */
const base = ADDON_URL.replace(/\/manifest\.json$/, '').replace(/\/+$/, '');

export const myStreamsManifest: Manifest = {
  id: `app.moto.mystreams.${ADDON_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  version: '0.1.0',
  name: ADDON_NAME,
  description: `Streams from ${ADDON_NAME}.`,
  types: ['movie', 'series'],
  resources: ['stream'],
  idPrefixes: ['tt'],          // IMDb ids: tt0111161 (movie), tt0944947:1:2 (series S1E2)
  catalogs: [],
  behaviorHints: { p2p: true },
  official: true,
};

const cache = new TTLCache<Stream[]>(30 * 60_000, 1000);

/** Make sure every stream says which addon it came from, keeping the upstream label. */
function label(s: Stream): Stream {
  const name = s.name?.includes(ADDON_NAME) ? s.name : `${ADDON_NAME}${s.name ? `\n${s.name}` : ''}`;
  return { ...s, name };
}

export const myStreamsAddon = new AddonBuilder(myStreamsManifest)
  .stream(async ({ type, id }) => {
    if (!/^tt\d+/.test(id)) return { streams: [] };
    const url = `${base}/stream/${type}/${encodeURIComponent(id)}.json`;
    const streams = await cache.get(url, async () => {
      const data = await fetchJson<{ streams?: Stream[] }>(url);
      return (data.streams ?? []).map(label);
    });
    return { streams, cacheMaxAge: 1800 };
  })
  .build();
