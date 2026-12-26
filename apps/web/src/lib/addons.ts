import type { Manifest, MetaPreview, Meta, Stream, CatalogDef } from './types';
import { serverUrl } from './server';
import { useAddons, type InstalledAddon } from '../store/addons';

export interface LoadedAddon extends InstalledAddon { manifest: Manifest; base: string }

const manifestCache = new Map<string, Promise<Manifest>>();
const respCache = new Map<string, { at: number; data: Promise<unknown> }>();
const TTL = 10 * 60_000;

/** Resolve the transport URL (official addons follow the configured server). */
export function transportUrl(a: InstalledAddon) {
  return a.official ? `${serverUrl()}/addons/${a.official}/manifest.json` : a.url;
}
const baseOf = (manifestUrl: string) => manifestUrl.replace(/\/manifest\.json(\?.*)?$/, '');

export function normalizeAddonUrl(input: string) {
  let u = input.trim().replace(/^stremio:\/\//, 'https://');
  if (!/^https?:\/\//.test(u)) u = `https://${u}`;
  if (!/manifest\.json(\?|$)/.test(u)) u = `${u.replace(/\/+$/, '')}/manifest.json`;
  return u;
}

/**
 * Addons that the browser can't call (no CORS headers, or plain http on an https page) are asked
 * through the Ember server instead. Direct first: it's faster and uses the viewer's own connection.
 */
const viaServer = (url: string) => `${serverUrl()}/api/addon?url=${encodeURIComponent(url)}`;
const ours = (url: string) => url.startsWith(serverUrl()) || (typeof location !== 'undefined' && url.startsWith(location.origin));
const insecureHere = (url: string) => typeof location !== 'undefined' && location.protocol === 'https:' && url.startsWith('http:') && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);

async function getJson<T>(url: string, timeout = 12000, fresh = false): Promise<T> {
  const hit = respCache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.data as Promise<T>;
  // `fresh`: ask the server again rather than trusting the browser's HTTP cache
  const once = (u: string) => fetch(u, { signal: AbortSignal.timeout(timeout), ...(fresh ? { cache: 'no-cache' as const } : {}) }).then((r) => {
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { http: true });
    return r.json();
  });
  const data = ours(url) ? once(url)
    : insecureHere(url) ? once(viaServer(url))
    // a network/CORS failure (not an HTTP error from the addon itself): try through the server
    : once(url).catch((e: Error & { http?: boolean }) => { if (e.http) throw e; return once(viaServer(url)); });
  respCache.set(url, { at: Date.now(), data });
  data.catch(() => respCache.delete(url));
  return data as Promise<T>;
}

/** A broken community addon must never take the app down: reject junk, fill in missing lists. */
function validManifest(m: Manifest): Manifest {
  if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.name !== 'string') throw new Error('Not a valid addon manifest');
  return {
    ...m,
    types: Array.isArray(m.types) ? m.types : [],
    catalogs: Array.isArray(m.catalogs) ? m.catalogs.filter((c) => c && typeof c.id === 'string' && typeof c.type === 'string') : [],
    resources: Array.isArray(m.resources) ? m.resources : [],
  };
}

export function fetchManifest(url: string): Promise<Manifest> {
  if (!manifestCache.has(url)) {
    const p = getJson<Manifest>(url).then(validManifest);
    manifestCache.set(url, p);
    p.catch(() => manifestCache.delete(url));
  }
  return manifestCache.get(url)!;
}

export async function loadAddons(): Promise<LoadedAddon[]> {
  const list = useAddons.getState().installed.filter((a) => a.enabled);
  const results = await Promise.allSettled(list.map(async (a) => {
    const url = transportUrl(a);
    return { ...a, manifest: await fetchManifest(url), base: baseOf(url) };
  }));
  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}

/** Anime ids (Kitsu, MyAnimeList, AniList, AniDB) are typed 'series'/'movie' by some addons and 'anime' by others. */
const ANIME_ID = /^(kitsu|mal|anilist|anidb):/;
/** The type to ask this addon with, or null if it doesn't serve this resource for this id. */
function typeFor(m: Manifest, resource: string, type: string, id: string): string | null {
  if (supports(m, resource, type, id)) return type;
  if (ANIME_ID.test(id) || type === 'anime') {
    for (const t of type === 'anime' ? ['series', 'movie'] : ['anime']) if (supports(m, resource, t, id)) return t;
  }
  return null;
}

function supports(m: Manifest, resource: string, type: string, id?: string) {
  for (const r of m.resources) {
    const name = typeof r === 'string' ? r : r.name;
    if (name !== resource) continue;
    const types = typeof r === 'string' ? m.types : r.types;
    const prefixes = typeof r === 'string' ? m.idPrefixes : r.idPrefixes ?? m.idPrefixes;
    if (!types.includes(type)) continue;
    if (id && prefixes?.length && !prefixes.some((p) => id.startsWith(p))) continue;
    return true;
  }
  return false;
}

const extraPath = (extra: Record<string, string | undefined>) => {
  const e = Object.entries(extra).filter(([, v]) => v !== undefined && v !== '') as [string, string][];
  return e.length ? `/${e.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}` : '';
};

export async function fetchCatalog(addon: LoadedAddon, c: CatalogDef, extra: Record<string, string | undefined> = {}): Promise<MetaPreview[]> {
  const url = `${addon.base}/catalog/${c.type}/${encodeURIComponent(c.id)}${extraPath(extra)}.json`;
  const r = await getJson<{ metas?: MetaPreview[] }>(url);
  return (r.metas ?? []).filter((m) => m && m.id && m.name);
}

/** Catalogs that can be shown as a row without user input. */
export const browsable = (c: CatalogDef) => !c.extra?.some((e) => e.isRequired) && c.id !== 'search';

export async function fetchMeta(addons: LoadedAddon[], type: string, id: string, preferred?: string): Promise<{ meta: Meta; addon: LoadedAddon } | null> {
  const candidates = addons.flatMap((a) => { const t = typeFor(a.manifest, 'meta', type, id); return t ? [{ a, t }] : []; });
  candidates.sort((x, y) => Number(y.a.manifest.id === preferred) - Number(x.a.manifest.id === preferred));
  for (const { a, t } of candidates) {
    try {
      const r = await getJson<{ meta: Meta | null }>(`${a.base}/meta/${t}/${encodeURIComponent(id)}.json`);
      if (r.meta) return { meta: r.meta, addon: a };
    } catch { /* try next addon */ }
  }
  return null;
}

export interface SourcedStream extends Stream { addonName: string; addonId: string }

/** Same torrent file, or same URL, counts as a duplicate. */
const streamKey = (s: Stream) => (s.infoHash ? `${s.infoHash.toLowerCase()}:${s.fileIdx ?? ''}` : s.url ?? s.torrentUrl ?? s.ytId ?? s.externalUrl ?? JSON.stringify(s));

/**
 * Streams from one addon. An addon that forwards to others (`upstreams`, e.g. Torrentio) is asked
 * through those directly from this browser, on the viewer's own connection; the Ember server is
 * only the fallback, since cloud servers are often blocked or rate-limited by such addons.
 */
async function streamsFrom(a: LoadedAddon, type: string, id: string): Promise<Stream[]> {
  const path = `/stream/${type}/${encodeURIComponent(id)}.json`;
  const ups = a.manifest.upstreams ?? [];
  if (ups.length) {
    const direct = await Promise.all(ups.map((u) => getJson<{ streams?: Stream[] }>(`${u.replace(/\/manifest\.json$/, '').replace(/\/+$/, '')}${path}`, 15000, true).then((r) => r.streams ?? [], () => null)));
    if (direct.some((r) => r !== null)) {
      const seen = new Set<string>();
      const out: Stream[] = [];
      for (const s of direct.flat()) {
        if (!s || seen.has(streamKey(s))) continue;
        seen.add(streamKey(s));
        out.push({ ...s, name: s.name?.includes(a.manifest.name) ? s.name : `${a.manifest.name}${s.name ? `\n${s.name}` : ''}` });
      }
      return out;
    }
  }
  return (await getJson<{ streams?: Stream[] }>(`${a.base}${path}`, 25000, true)).streams ?? [];
}

/** Ask every stream addon in parallel; stream results in as each addon answers. */
export async function fetchStreams(addons: LoadedAddon[], type: string, id: string, onPartial?: (s: SourcedStream[]) => void): Promise<SourcedStream[]> {
  const all: SourcedStream[] = [];
  await Promise.allSettled(addons.flatMap((a) => { const t = typeFor(a.manifest, 'stream', type, id); return t ? [{ a, t }] : []; }).map(async ({ a, t }) => {
    const streams = await streamsFrom(a, t, id);
    all.push(...streams.map((s) => ({ ...s, addonName: a.manifest.name, addonId: a.manifest.id })));
    onPartial?.([...all]);
  }));
  // Never remember "nothing found": the next visit asks again (an addon may have been down)
  if (!all.length) for (const k of [...respCache.keys()]) if (k.includes(`/stream/`) && k.includes(encodeURIComponent(id))) respCache.delete(k);
  return all;
}

export async function searchAll(addons: LoadedAddon[], query: string) {
  const jobs = addons.flatMap((a) => a.manifest.catalogs
    .filter((c) => c.extra?.some((e) => e.name === 'search'))
    .map(async (c) => ({ addon: a, catalog: c, metas: await fetchCatalog(a, c, { search: query }).catch(() => []) })));
  return (await Promise.all(jobs)).filter((r) => r.metas.length);
}
