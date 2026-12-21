import { useSettings } from '../store/settings';
import type { Stream } from './types';

/** Base URL of the Moto streaming server (torrents, live proxy, official addons). */
export function serverUrl(): string {
  const s = useSettings.getState().serverUrl.trim().replace(/\/+$/, '');
  if (s) return s;
  if (typeof location !== 'undefined' && /^https?:/.test(location.protocol)) return location.origin;
  return 'http://127.0.0.1:11470';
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
  return `${serverUrl()}/api/torrent/${s.infoHash}/${s.fileIdx ?? -1}${q ? `?${q}` : ''}`;
}

export const torrentPath = (infoHash: string, idx: number | undefined, suffix = '') =>
  `${serverUrl()}/api/torrent/${infoHash}/${idx ?? -1}${suffix}`;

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
  const r = await fetch(`${serverUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ torrentUrl: torrentFileUrl }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not load torrent');
  return r.json();
}

export async function addTorrentFile(torrentFile: string) {
  const r = await fetch(`${serverUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ torrentFile }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not open that .torrent file');
  return r.json() as Promise<Awaited<ReturnType<typeof addMagnet>>>;
}

export async function addMagnet(magnet: string) {
  const r = await fetch(`${serverUrl()}/api/torrent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ magnet }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Could not load magnet');
  return r.json() as Promise<{ infoHash: string; name: string; files: { index: number; name: string; length: number; isVideo: boolean }[] }>;
}
