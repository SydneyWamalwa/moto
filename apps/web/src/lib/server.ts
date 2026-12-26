import { useSettings } from '../store/settings';
import type { Stream } from './types';

/** Base URL of the Ember streaming server (torrents, live proxy, official addons). */
export function serverUrl(): string {
  const s = useSettings.getState().serverUrl.trim().replace(/\/+$/, '');
  if (s) return s;
  if (typeof location !== 'undefined' && /^https?:/.test(location.protocol)) return location.origin;
  return 'http://127.0.0.1:11470';
}

declare global {
  interface Window {
    /** Set by the Ember desktop app (apps/desktop/preload.cjs). */
    moto?: { platform: string; desktop: boolean; streamUrl?: string; version?: string; autoUpdate?: boolean };
  }
}

/**
 * Where torrents play from. Torrents download on whichever machine runs this server, so an Ember app
 * on the viewer's own computer (desktop app, or found from Settings) streams over their own internet,
 * far faster than a shared cloud server. Everything else (addons, catalogs, live TV) stays on serverUrl().
 */
let localAlive = false;
/** The desktop app's own streaming server answered (null: not checked yet). */
let desktopAlive: boolean | null = null;

export function streamUrl(): string {
  const desktop = typeof window !== 'undefined' ? window.moto?.streamUrl : undefined;
  // If the app's built-in server isn't running, play through the cloud rather than fail
  if (desktop && desktopAlive !== false) return desktop.replace(/\/+$/, '');
  const local = useSettings.getState().streamUrl.trim().replace(/\/+$/, '');
  if (local && localAlive) return local;
  return serverUrl();
}
/** Streaming from this computer right now (desktop app or a local Ember found in Settings). */
export const streamingLocally = () => streamUrl() !== serverUrl();

/** Ports the desktop app listens on (11470 is left to Stremio, which many people also run). */
export const LOCAL_PORTS = [11475, 11476, 11477, 11478, 11479];

async function isMoto(url: string, timeout = 1500) {
  try {
    const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(timeout) });
    return r.ok && ['Ember', 'Moto'].includes((await r.json())?.name); // 'Moto': desktop apps from before the rename
  } catch {
    return false;
  }
}

/** Re-check the saved local server (app start, and before playing). Falls back to the cloud quietly. */
export async function checkLocalStreamer(): Promise<boolean> {
  const desktop = typeof window !== 'undefined' ? window.moto?.streamUrl : undefined;
  if (desktop) {
    desktopAlive = await isMoto(desktop.replace(/\/+$/, ''), 3000);
    if (!desktopAlive) console.error('[ember] the app\'s streaming server is not answering; using the cloud server');
    return desktopAlive;
  }
  const saved = useSettings.getState().streamUrl.trim().replace(/\/+$/, '');
  localAlive = saved ? await isMoto(saved) : false;
  return localAlive;
}

/** Look for the Ember desktop app on this computer. Returns its address, or null. */
export async function findLocalStreamer(): Promise<string | null> {
  const hits = await Promise.all(LOCAL_PORTS.map(async (p) => ((await isMoto(`http://127.0.0.1:${p}`, 2500)) ? `http://127.0.0.1:${p}` : null)));
  return hits.find(Boolean) ?? null;
}

export interface Health { name: string; version: string; tmdb: boolean; region: string; omdb?: boolean; social?: boolean; trakt?: boolean; catalogs?: 'tmdb' | 'trakt' | null }

export async function checkServer(url = serverUrl()): Promise<Health | null> {
  try {
    const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(4000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

const trackers = (s: Stream) => (s.sources ?? []).filter((x) => x.startsWith('tracker:')).map((x) => `tr=${encodeURIComponent(x.slice(8))}`).join('&');

export function torrentUrl(s: Stream & { infoHash: string }) {
  const q = trackers(s);
  return `${streamUrl()}/api/torrent/${s.infoHash}/${s.fileIdx ?? -1}${q ? `?${q}` : ''}`;
}

export const torrentPath = (infoHash: string, idx: number | undefined, suffix = '') =>
  `${streamUrl()}/api/torrent/${infoHash}/${idx ?? -1}${suffix}`;

/** Live/HTTP streams that need headers, CORS or are http on an https page go through the proxy. */
export function proxiedUrl(url: string, headers?: Record<string, string>) {
  const h = headers && Object.keys(headers).length ? `&h=${btoa(JSON.stringify(headers)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}` : '';
  return `${serverUrl()}/api/hls?url=${encodeURIComponent(url)}${h}`;
}

/** Warm a torrent up (connect to peers, fetch first megabytes) before the user hits play. */
export function prefetchTorrent(s: Stream) {
  if (!s.infoHash) return;
  const q = trackers(s);
  fetch(`${torrentPath(s.infoHash, s.fileIdx, '/prefetch')}${q ? `?${q}` : ''}`, { method: 'POST' }).catch(() => {});
}

export async function resolveTorrentUrl(torrentFileUrl: string): Promise<{ infoHash: string }> {
  const r = await fetch(`${streamUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ torrentUrl: torrentFileUrl }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not load torrent');
  return r.json();
}

export async function addTorrentFile(torrentFile: string) {
  const r = await fetch(`${streamUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ torrentFile }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not open that .torrent file');
  return r.json() as Promise<Awaited<ReturnType<typeof addMagnet>>>;
}

export async function addMagnet(magnet: string) {
  const r = await fetch(`${streamUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ magnet }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not load magnet');
  return r.json() as Promise<{ infoHash: string; name: string; files: { index: number; name: string; length: number; isVideo: boolean }[] }>;
}
