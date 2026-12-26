import { AddonBuilder, type Manifest, type MetaPreview, type Stream, type Quality } from '@moto/addon-sdk';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TTLCache, fetchJson } from '../util/cache.js';
import { config } from '../config.js';

/**
 * Ember Live — free-to-air TV channels by country, from the community-maintained
 * iptv-org index of publicly available streams (https://github.com/iptv-org/iptv).
 */
/** The same index, served from three places: if one is unreachable from the server, try the next. */
const MIRRORS = [
  'https://iptv-org.github.io/api',
  'https://raw.githubusercontent.com/iptv-org/api/gh-pages',
  'https://cdn.jsdelivr.net/gh/iptv-org/api@gh-pages',
];
const DISK = join(config.cacheDir, 'iptv');

/** Fetch one index file from the first mirror that answers; keep a copy on disk for when none do. */
async function indexFile<T>(name: string): Promise<T> {
  for (const base of MIRRORS) {
    try {
      const data = await fetchJson<T>(`${base}/${name}.json`, undefined, 30000);
      void mkdir(DISK, { recursive: true }).then(() => writeFile(join(DISK, `${name}.json`), JSON.stringify(data))).catch(() => {});
      return data;
    } catch (e) {
      console.warn(`[live] ${base}/${name}.json: ${(e as Error).message}`);
    }
  }
  return JSON.parse(await readFile(join(DISK, `${name}.json`), 'utf8')) as T; // last good copy
}
const cache = new TTLCache<unknown>(6 * 60 * 60_000, 10);

export const AFRICA = [
  'DZ', 'AO', 'BJ', 'BW', 'BF', 'BI', 'CV', 'CM', 'CF', 'TD', 'KM', 'CG', 'CD', 'CI', 'DJ', 'EG', 'GQ', 'ER', 'SZ', 'ET',
  'GA', 'GM', 'GH', 'GN', 'GW', 'KE', 'LS', 'LR', 'LY', 'MG', 'MW', 'ML', 'MR', 'MU', 'MA', 'MZ', 'NA', 'NE', 'NG', 'RW',
  'ST', 'SN', 'SC', 'SL', 'SO', 'ZA', 'SS', 'SD', 'TZ', 'TG', 'TN', 'UG', 'ZM', 'ZW',
];
const CATEGORIES = ['news', 'sports', 'entertainment', 'movies', 'series', 'music', 'kids', 'documentary', 'religious', 'general', 'business', 'lifestyle', 'culture', 'education'];

export const liveManifest: Manifest = {
  id: 'app.moto.live',
  version: '1.0.0',
  name: 'Ember Live',
  description: 'Free live TV from every African country, the UK, the USA and the rest of the world. Browse by country and category.',
  types: ['tv'],
  resources: ['catalog', 'meta', 'stream'],
  idPrefixes: ['iptv:'],
  catalogs: [
    { type: 'tv', id: 'africa', name: 'Africa', group: 'Live TV', extra: [{ name: 'country', options: AFRICA }, { name: 'genre', options: CATEGORIES }, { name: 'search' }, { name: 'skip' }] },
    { type: 'tv', id: 'uk', name: 'United Kingdom', group: 'Live TV', extra: [{ name: 'genre', options: CATEGORIES }, { name: 'search' }, { name: 'skip' }] },
    { type: 'tv', id: 'us', name: 'United States', group: 'Live TV', extra: [{ name: 'genre', options: CATEGORIES }, { name: 'search' }, { name: 'skip' }] },
    { type: 'tv', id: 'world', name: 'Global', group: 'Live TV', extra: [{ name: 'country' }, { name: 'genre', options: CATEGORIES }, { name: 'search' }, { name: 'skip' }] },
  ],
  official: true,
};

/**
 * Kenyan broadcasters that stream live on their official YouTube channels (checked Dec 2026).
 * `id` is the iptv-org channel id where one exists (so the logo and details come from there);
 * `youtube` is the channel path, by id, which never changes even if the @handle does.
 * To add a channel: open its YouTube page, copy the UC… id from the URL or "Share channel".
 * Stations that don't broadcast live on YouTube (KTN Home, Y254, Heritage, Ebru, Switch, Kiss,
 * KTN Burudani, Look, Spark) are left out: there is no public live stream to play.
 */
const KENYA_YOUTUBE: { id: string; name: string; youtube: string; categories: string[]; video?: string }[] = [
  // `video`: the channel's long-running 24/7 live video, used when YouTube won't answer the live
  // check (it often treats cloud servers as bots). Update it if a channel starts a new 24/7 stream.
  { id: 'CitizenTV.ke', name: 'Citizen TV', youtube: 'channel/UChBQgieUidXV1CmDxSdRm3g', categories: ['general', 'news'] },
  { id: 'NTVKenya.ke', name: 'NTV Kenya', youtube: 'channel/UCqBJ47FjJcl61fmSbcadAVg', categories: ['general', 'news'], video: '7e7oWCy-U8U' },
  { id: 'KTNNews.ke', name: 'KTN News', youtube: 'channel/UCKVsdeoHExltrWMuK0hOWmg', categories: ['news'], video: '8ptxgAEhUFM' },
  { id: 'K24.ke', name: 'K24 TV', youtube: 'channel/UCt3SE-Mvs3WwP7UW-PiFdqQ', categories: ['general', 'news'], video: 'EEaLEQkPYAk' },
  { id: 'TV47Kenya.ke', name: 'TV47', youtube: 'channel/UC_zA9UIWE1fB-jfFk_DBSYw', categories: ['general', 'news'], video: 'VU2F9OwiVpM' },
  { id: 'KBCChannel1.ke', name: 'KBC Channel 1', youtube: 'channel/UCypNjM5hP1qcUqQZe57jNfg', categories: ['general', 'news'] },
];
const YOUTUBE_BY_CHANNEL = new Map(KENYA_YOUTUBE.map((k) => [k.id, k]));
const YT_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'en', Cookie: 'SOCS=CAI; CONSENT=YES+1' };

/** Does this video still exist and allow embedding? (oEmbed answers cloud servers too.) */
async function embeddable(videoId: string): Promise<boolean> {
  const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`, { signal: AbortSignal.timeout(8000) });
  await r.body?.cancel();
  return r.ok;
}

/**
 * The video id of a YouTube channel's current live broadcast, or null when it's off air.
 * If YouTube won't say (bot check from a cloud server), fall back to the channel's 24/7 video.
 */
const ytLive = new TTLCache<string | null>(5 * 60_000, 100);
function youtubeLiveId(ch: { youtube: string; video?: string }): Promise<string | null> {
  return ytLive.get(ch.youtube, async () => {
    let html = '';
    try {
      const res = await fetch(`https://www.youtube.com/${ch.youtube}/live`, { headers: YT_HEADERS, signal: AbortSignal.timeout(10000) });
      html = await res.text();
    } catch { /* fall through to the fallback */ }
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? '';
    const live = canonical.match(/watch\?v=([\w-]{11})/)?.[1];
    if (live && !/LIVE_STREAM_OFFLINE/.test(html) && !/"playableInEmbed":false/.test(html)) return live;
    if (live || /\/channel\//.test(canonical)) return null; // YouTube answered: not live right now
    return ch.video && (await embeddable(ch.video).catch(() => false)) ? ch.video : null;
  }).catch(() => null);
}

/**
 * Kenya only: hide channels whose streams are down (dead links are common in the public index).
 * A stream counts as working if its playlist answers; results are kept for 20 minutes.
 */
const KENYA_CHECK = new Set(['KE']);
const alive = new TTLCache<boolean>(20 * 60_000, 3000);
function streamWorks(s: RawStream): Promise<boolean> {
  return alive.get(s.url, async () => {
    const headers: Record<string, string> = { 'User-Agent': s.user_agent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
    if (s.referrer) headers.Referer = s.referrer;
    try {
      const r = await fetch(s.url, { headers, signal: AbortSignal.timeout(8000) });
      if (!r.ok) { await r.body?.cancel(); return false; }
      if (!/\.m3u8?(\?|$)/i.test(s.url) && !/mpegurl/i.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return true; }
      return (await r.text()).trimStart().startsWith('#EXTM3U');
    } catch { return false; }
  });
}
async function channelWorks(id: string, streams: RawStream[] | undefined): Promise<boolean> {
  const yt = YOUTUBE_BY_CHANNEL.get(id);
  const checks = [...(streams ?? []).map(streamWorks), ...(yt ? [youtubeLiveId(yt).then(Boolean)] : [])];
  if (!checks.length) return false;
  // true as soon as any one works
  return new Promise((resolve) => {
    let left = checks.length;
    for (const c of checks) c.then((ok) => { if (ok) resolve(true); else if (--left === 0) resolve(false); });
  });
}

interface Channel { id: string; name: string; country: string; categories: string[]; is_nsfw: boolean; closed: string | null; logo?: string; website?: string; network?: string }
interface RawStream { channel: string | null; url: string; quality?: string | null; referrer?: string | null; user_agent?: string | null; title?: string }
interface Logo { channel: string; url: string; width?: number }

interface Index { channels: Map<string, Channel & { logoUrl?: string }>; streams: Map<string, RawStream[]> }

async function load(): Promise<Index> {
  return cache.get('index', async () => {
    const [channels, streams, logos, blocklist] = await Promise.all([
      indexFile<Channel[]>('channels'),
      indexFile<RawStream[]>('streams'),
      indexFile<Logo[]>('logos').catch(() => [] as Logo[]),
      indexFile<{ channel: string }[]>('blocklist').catch(() => []),
    ]);
    const blocked = new Set(blocklist.map((b) => b.channel));
    const logoBy = new Map<string, string>();
    for (const l of logos) if (!logoBy.has(l.channel)) logoBy.set(l.channel, l.url);

    const byChannel = new Map<string, RawStream[]>();
    for (const s of streams) {
      if (!s.channel) continue;
      const list = byChannel.get(s.channel) ?? [];
      list.push(s);
      byChannel.set(s.channel, list);
    }
    // Kenyan YouTube channels that iptv-org doesn't list yet
    const known = new Set(channels.map((c) => c.id));
    for (const k of KENYA_YOUTUBE) {
      if (!known.has(k.id)) channels.push({ id: k.id, name: k.name, country: 'KE', categories: k.categories, is_nsfw: false, closed: null });
    }
    const index = new Map<string, Channel & { logoUrl?: string }>();
    for (const c of channels) {
      const yt = YOUTUBE_BY_CHANNEL.get(c.id);
      if (yt) { c.name = yt.name; c.closed = null; blocked.delete(c.id); }
      if (c.is_nsfw || c.closed || blocked.has(c.id) || !(byChannel.has(c.id) || yt)) continue;
      index.set(c.id, { ...c, logoUrl: logoBy.get(c.id) ?? c.logo });
    }
    // Check Kenyan streams in the background so the first Kenya page opens quickly
    for (const c of index.values()) if (KENYA_CHECK.has(c.country)) void channelWorks(c.id, byChannel.get(c.id));
    return { channels: index, streams: byChannel };
  }) as Promise<Index>;
}

const flag = (cc: string) => cc.toUpperCase().replace(/./g, (ch) => String.fromCodePoint(127397 + ch.charCodeAt(0)));

function toPreview(c: Channel & { logoUrl?: string }): MetaPreview {
  return {
    id: `iptv:${c.id}`,
    type: 'tv',
    name: c.name,
    poster: c.logoUrl,
    posterShape: 'square',
    logo: c.logoUrl,
    genres: c.categories,
    country: c.country,
    releaseInfo: `${flag(c.country)} ${c.country}`,
    description: [c.network && `Network: ${c.network}`, c.categories.length && `Categories: ${c.categories.join(', ')}`].filter(Boolean).join(' · '),
  };
}

function quality(q?: string | null): Quality {
  const n = Number(q?.replace(/\D/g, '') ?? 0);
  if (n >= 2160) return '4K';
  if (n >= 1080) return '1080p';
  if (n >= 720) return '720p';
  if (n >= 480) return '480p';
  if (n > 0) return 'SD';
  return 'Live';
}

const PAGE = 100;

export const liveAddon = new AddonBuilder(liveManifest)
  .catalog(async ({ id, extra }) => {
    const { channels, streams } = await load();
    const countries = id === 'africa' ? new Set(extra.country ? [extra.country] : AFRICA)
      : id === 'uk' ? new Set(['GB', 'UK'])
      : id === 'us' ? new Set(['US'])
      : extra.country ? new Set([extra.country.toUpperCase()]) : null;
    const q = extra.search?.toLowerCase();
    let list = [...channels.values()].filter((c) =>
      (!countries || countries.has(c.country))
      && (!extra.genre || c.categories.includes(extra.genre))
      && (!q || c.name.toLowerCase().includes(q)));
    // Kenyan channels are shown only while at least one of their streams works
    const checked = await Promise.all(list.map((c) => (KENYA_CHECK.has(c.country) ? channelWorks(c.id, streams.get(c.id)) : true)));
    list = list.filter((_, i) => checked[i]);
    // Main Kenyan channels first, then channels with logos, then A–Z
    const featured = (c: Channel) => Number(YOUTUBE_BY_CHANNEL.has(c.id));
    list.sort((a, b) => featured(b) - featured(a) || Number(!!b.logoUrl) - Number(!!a.logoUrl) || a.name.localeCompare(b.name));
    const skip = Number(extra.skip ?? 0);
    return { metas: list.slice(skip, skip + PAGE).map(toPreview), cacheMaxAge: 900 };
  })
  .meta(async ({ id }) => {
    const { channels } = await load();
    const c = channels.get(id.replace(/^iptv:/, ''));
    return { meta: c ? { ...toPreview(c), links: c.website ? [{ name: 'Website', category: 'website', url: c.website }] : [] } : null };
  })
  .stream(async ({ id }) => {
    const { streams } = await load();
    const channelId = id.replace(/^iptv:/, '');
    let list = streams.get(channelId) ?? [];
    // Kenya: leave out links that are down
    if (KENYA_CHECK.has(channelId.split('.').pop()?.toUpperCase() ?? '')) {
      const ok = await Promise.all(list.map(streamWorks));
      list = list.filter((_, i) => ok[i]);
    }
    const out: Stream[] = list.map((s) => {
      const request: Record<string, string> = {};
      if (s.referrer) request.Referer = s.referrer;
      if (s.user_agent) request['User-Agent'] = s.user_agent;
      const q = quality(s.quality);
      return {
        url: s.url,
        name: `Ember Live\n${q}`,
        title: s.title ?? 'Live stream',
        quality: q,
        behaviorHints: Object.keys(request).length ? { notWebReady: true, proxyHeaders: { request } } : undefined,
      };
    });
    // Highest quality first
    const rank = ['4K', '1080p', '720p', '480p', 'SD', 'Live'];
    out.sort((a, b) => rank.indexOf(a.quality!) - rank.indexOf(b.quality!));

    // Official YouTube live broadcast first, plus a link to open it on YouTube
    const yt = YOUTUBE_BY_CHANNEL.get(id.replace(/^iptv:/, ''));
    if (yt) {
      const videoId = await youtubeLiveId(yt);
      if (videoId) out.unshift({ ytId: videoId, name: 'Ember Live\nYouTube', title: `${yt.name} · live on YouTube`, quality: 'Live' });
      out.push({ externalUrl: `https://www.youtube.com/${yt.youtube}/live`, name: 'Ember Live\nYouTube', title: videoId ? 'Open on YouTube' : 'Off air right now · open on YouTube' });
    }
    return { streams: out, cacheMaxAge: yt ? 300 : 600 };
  })
  .build();
