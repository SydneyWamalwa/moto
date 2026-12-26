import { AddonBuilder, type Manifest, type Stream } from '@moto/addon-sdk';
import { TTLCache, fetchJson } from '../util/cache.js';

// ═════════════════════════════════════════════════════════════════════════════════════════
//  PUT YOUR ADDON HERE
// ═════════════════════════════════════════════════════════════════════════════════════════

/** The name users see on the Addons page and next to each stream. */
const ADDON_NAME = 'Torrentio';                          // ← REPLACE with your addon's name

/**
 * The addon's link: its manifest URL, with or without "/manifest.json".
 * If your addon has a configured link (e.g. https://host/<config>/manifest.json), paste all of it.
 */
const ADDON_URL = 'https://torrentio.strem.fun/manifest.json';         // ← REPLACE with your addon's link

/**
 * Optional: more Stremio-protocol stream addons to search at the same time.
 * Their results are merged with ADDON_URL's, and duplicate magnets are removed.
 * Example: ['https://some-other-addon.example/manifest.json']
 */
const EXTRA_URLS: string[] = [];

// ═════════════════════════════════════════════════════════════════════════════════════════
//  Nothing below needs to change.
// ═════════════════════════════════════════════════════════════════════════════════════════

/**
 * Ember asks this addon for `/stream/{type}/{id}.json` whenever a movie or episode is opened.
 * It asks every URL above at once, merges what comes back in any format (magnets, .torrent
 * URLs, direct files, HLS, YouTube, external links) and removes duplicate torrents.
 */
const bases = [ADDON_URL, ...EXTRA_URLS].map((u) => u.trim().replace(/\/manifest\.json$/, '').replace(/\/+$/, '')).filter(Boolean);

export const myStreamsManifest: Manifest = {
  id: `app.moto.mystreams.${ADDON_NAME.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  version: '0.2.0',
  name: ADDON_NAME,
  description: `Streams from ${ADDON_NAME}.`,
  types: ['movie', 'series', 'anime'],
  resources: ['stream'],
  // IMDb ids: tt0111161 (movie), tt0944947:1:2 (series S1E2); Kitsu ids for anime: kitsu:1376:1 (episode 1)
  idPrefixes: ['tt', 'kitsu'],
  catalogs: [],
  behaviorHints: { p2p: true },
  official: true,
  // The app asks these directly from the viewer's browser (their own connection), and only falls
  // back to this server if that fails: cloud servers are often blocked or rate-limited upstream.
  upstreams: bases,
};

const cache = new TTLCache<Stream[]>(30 * 60_000, 1000);
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Accept: 'application/json' };

/** Make sure every stream says which addon it came from, keeping the upstream label. */
function label(s: Stream): Stream {
  const name = s.name?.includes(ADDON_NAME) ? s.name : `${ADDON_NAME}${s.name ? `\n${s.name}` : ''}`;
  return { ...s, name };
}

/** Same torrent file, or same URL, counts as a duplicate. */
const keyOf = (s: Stream) => (s.infoHash ? `${s.infoHash.toLowerCase()}:${s.fileIdx ?? ''}` : s.url ?? s.torrentUrl ?? s.ytId ?? s.externalUrl ?? JSON.stringify(s));

/** Streams from one upstream addon, retried once; null when it couldn't be reached. */
async function fromAddon(base: string, type: string, id: string): Promise<Stream[] | null> {
  const url = `${base}/stream/${type}/${encodeURIComponent(id)}.json`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await cache.get(url, async () => (await fetchJson<{ streams?: Stream[] }>(url, { headers: HEADERS }, 20000)).streams ?? []);
    } catch (e) {
      console.warn(`[mystreams] ${url}: ${(e as Error).message}`);
      lastError = (e as Error).message;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
    }
  }
  return null;
}
let lastError = '';

export const myStreamsAddon = new AddonBuilder(myStreamsManifest)
  .stream(async ({ type, id }) => {
    if (!/^tt\d+/.test(id)) return { streams: [] };
    const results = await Promise.all(bases.map((b) => fromAddon(b, type, id)));
    // None answered: report an error (never cached) instead of an empty list that looks like "no streams"
    if (results.every((r) => r === null)) throw new Error(`Couldn't reach ${ADDON_NAME}: ${lastError}`);
    const seen = new Set<string>();
    const streams: Stream[] = [];
    for (const s of results.flat()) {
      if (!s) continue;
      const k = keyOf(s);
      if (seen.has(k)) continue;
      seen.add(k);
      streams.push(label(s));
    }
    // Cache good answers longer than empty or partial ones, which may fill in soon
    return { streams, cacheMaxAge: streams.length && !results.includes(null) ? 1800 : 120 };
  })
  .build();
