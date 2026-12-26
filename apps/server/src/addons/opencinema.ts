import { AddonBuilder, type Manifest, type Meta, type MetaPreview, type Stream, type Quality } from '@moto/addon-sdk';
import { TTLCache, fetchJson } from '../util/cache.js';

/**
 * Ember Open Cinema — films that are free to watch and share:
 *  - Blender Foundation open movies (Creative Commons), streamed over BitTorrent
 *  - Public-domain feature films from the Internet Archive, via direct HTTP or the Archive's torrents
 */
const cache = new TTLCache<unknown>(12 * 60 * 60_000, 500);
const WS_TRACKERS = ['tracker:wss://tracker.webtorrent.dev', 'tracker:wss://tracker.openwebtorrent.com', 'tracker:udp://tracker.opentrackr.org:1337/announce'];

const BLENDER: (Meta & { infoHash: string })[] = [
  { id: 'blender:sintel', type: 'movie', name: 'Sintel', releaseInfo: '2010', runtime: '15 min', genres: ['Animation', 'Fantasy'],
    description: 'A lonely young woman, Sintel, helps and befriends a dragon, whom she calls Scales. When he is kidnapped by an adult dragon, Sintel sets out on a dangerous quest to find him.',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Sintel_poster.jpg/400px-Sintel_poster.jpg', infoHash: '08ada5a7a6183aae1e09d831df6748d566095a10' },
  { id: 'blender:big-buck-bunny', type: 'movie', name: 'Big Buck Bunny', releaseInfo: '2008', runtime: '10 min', genres: ['Animation', 'Comedy'],
    description: 'A giant rabbit with a heart bigger than himself takes revenge on three bullying rodents.',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Big_buck_bunny_poster_big.jpg/400px-Big_buck_bunny_poster_big.jpg', infoHash: 'dd8255ecdc7ca55fb0bbf81323d87062db1f6d1c' },
  { id: 'blender:tears-of-steel', type: 'movie', name: 'Tears of Steel', releaseInfo: '2012', runtime: '12 min', genres: ['Science Fiction'],
    description: 'In an apocalyptic future, a group of soldiers and scientists takes refuge in Amsterdam to try to stop an army of robots.',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/70/Tos-poster.png/400px-Tos-poster.png', infoHash: '209c8226b299b308beaf2b9cd3fb49212dbd13ec' },
  { id: 'blender:cosmos-laundromat', type: 'movie', name: 'Cosmos Laundromat', releaseInfo: '2015', runtime: '12 min', genres: ['Animation', 'Drama'],
    description: 'On a desolate island, a suicidal sheep named Franck meets his fate in a quirky salesman, who offers him the gift of a lifetime.',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/Cosmos_Laundromat_poster.jpg/400px-Cosmos_Laundromat_poster.jpg', infoHash: 'c9e15763f722f23e98a29decdfae341b98d53056' },
];

export const openCinemaManifest: Manifest = {
  id: 'app.moto.opencinema',
  version: '1.0.0',
  name: 'Ember Open Cinema',
  description: 'Open movies and public-domain classics you can stream and share freely — over BitTorrent or direct.',
  types: ['movie'],
  resources: ['catalog', 'meta', 'stream'],
  idPrefixes: ['blender:', 'ia:'],
  catalogs: [
    { type: 'movie', id: 'open-movies', name: 'Open movies (Blender)' },
    { type: 'movie', id: 'classics', name: 'Public-domain classics', extra: [{ name: 'search' }, { name: 'skip' }] },
  ],
  behaviorHints: { p2p: true },
  official: true,
};

interface IADoc { identifier: string; title: string; year?: string; description?: string | string[] }
interface IAFile { name: string; format?: string; height?: string; size?: string }

const iaPreview = (d: IADoc): MetaPreview => ({
  id: `ia:${d.identifier}`,
  type: 'movie',
  name: d.title,
  poster: `https://archive.org/services/img/${d.identifier}`,
  releaseInfo: d.year,
  description: Array.isArray(d.description) ? d.description[0] : d.description,
});

async function iaSearch(search: string | undefined, skip: number): Promise<MetaPreview[]> {
  const q = `collection:(feature_films) AND mediatype:(movies)${search ? ` AND title:(${search.replace(/[^\w\s]/g, ' ')})` : ''}`;
  const page = Math.floor(skip / 50) + 1;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&fl[]=year&fl[]=description&sort[]=downloads+desc&rows=50&page=${page}&output=json`;
  const data = await cache.get(url, () => fetchJson(url)) as { response: { docs: IADoc[] } };
  return data.response.docs.map(iaPreview);
}

const heightQuality = (h?: string): Quality => {
  const n = Number(h ?? 0);
  return n >= 2000 ? '4K' : n >= 1000 ? '1080p' : n >= 700 ? '720p' : n >= 400 ? '480p' : n > 0 ? 'SD' : 'Unknown';
};

async function iaItem(id: string) {
  const url = `https://archive.org/metadata/${id}`;
  return cache.get(url, () => fetchJson(url)) as Promise<{ metadata: Record<string, any>; files: IAFile[] }>;
}

export const openCinemaAddon = new AddonBuilder(openCinemaManifest)
  .catalog(async ({ id, extra }) => {
    if (id === 'open-movies') return { metas: BLENDER.map(({ infoHash: _h, ...m }) => m) };
    return { metas: await iaSearch(extra.search, Number(extra.skip ?? 0)), cacheMaxAge: 86400 };
  })
  .meta(async ({ id }) => {
    const b = BLENDER.find((m) => m.id === id);
    if (b) { const { infoHash: _h, ...m } = b; return { meta: m }; }
    const ident = id.replace(/^ia:/, '');
    const item = await iaItem(ident);
    const md = item.metadata ?? {};
    return {
      meta: {
        ...iaPreview({ identifier: ident, title: md.title, year: md.year ?? md.date?.slice(0, 4), description: md.description }),
        released: md.date,
        runtime: md.runtime,
        director: md.director ? [].concat(md.director) : undefined,
        links: [{ name: 'Internet Archive', category: 'source', url: `https://archive.org/details/${ident}` }],
      },
      cacheMaxAge: 86400,
    };
  })
  .stream(async ({ id }) => {
    const b = BLENDER.find((m) => m.id === id);
    if (b) {
      return { streams: [{ infoHash: b.infoHash, fileIdx: -1, sources: WS_TRACKERS, name: 'Open Cinema\n1080p', title: `${b.name} · BitTorrent`, quality: '1080p' as const }] };
    }
    const ident = id.replace(/^ia:/, '');
    const item = await iaItem(ident);
    const videos = item.files.filter((f) => /\.(mp4|m4v|webm)$/i.test(f.name));
    const streams: Stream[] = videos.map((f) => ({
      url: `https://archive.org/download/${ident}/${encodeURIComponent(f.name)}`,
      name: `Open Cinema\n${heightQuality(f.height)}`,
      title: `${f.name}${f.size ? ` · ${(Number(f.size) / 1e6).toFixed(0)} MB` : ''}`,
      quality: heightQuality(f.height),
    }));
    const torrent = item.files.find((f) => f.name.endsWith('_archive.torrent'));
    if (torrent) {
      streams.push({ torrentUrl: `https://archive.org/download/${ident}/${torrent.name}`, name: 'Open Cinema\nP2P', title: 'Internet Archive torrent (web-seeded)', quality: 'Unknown' });
    }
    return { streams, cacheMaxAge: 86400 };
  })
  .build();
