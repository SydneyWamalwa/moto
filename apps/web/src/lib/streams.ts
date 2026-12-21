import { detectQuality, QUALITY_ORDER } from '@sdk/quality';
import type { Quality } from './types';
import type { SourcedStream } from './addons';

export { QUALITY_ORDER };
export const qualityOf = (s: SourcedStream): Quality => detectQuality(s);
export const isTorrent = (s: SourcedStream) => Boolean(s.infoHash || s.torrentUrl);

/** Parse seeders/size hints like "👤 120" or "💾 1.4 GB" that many addons put in titles. */
export function streamHints(s: SourcedStream) {
  const text = `${s.title ?? ''} ${s.description ?? ''}`;
  const seeders = Number(text.match(/👤\s*(\d+)/)?.[1] ?? text.match(/seed(?:er)?s?[:\s]+(\d+)/i)?.[1] ?? NaN);
  const size = text.match(/(\d+(?:\.\d+)?)\s*(GB|MB)/i);
  const bytes = size ? Number(size[1]) * (size[2].toUpperCase() === 'GB' ? 1e9 : 1e6) : NaN;
  return { seeders: Number.isNaN(seeders) ? undefined : seeders, bytes: Number.isNaN(bytes) ? undefined : bytes };
}

/**
 * Rank streams for the fastest good start:
 *  1. preferred quality (then nearest lower, then higher)
 *  2. direct/HLS before P2P (no peer discovery delay)
 *  3. more seeders first
 */
export function rankStreams(streams: SourcedStream[], preferred: Quality) {
  const pIdx = QUALITY_ORDER.indexOf(preferred);
  const dist = (q: Quality) => {
    const i = QUALITY_ORDER.indexOf(q);
    if (q === 'Unknown') return 50;
    return i >= pIdx ? i - pIdx : (pIdx - i) * 3; // prefer stepping down over stepping up (bandwidth)
  };
  return [...streams].sort((a, b) => {
    const d = dist(qualityOf(a)) - dist(qualityOf(b));
    if (d) return d;
    const t = Number(isTorrent(a)) - Number(isTorrent(b));
    if (t) return t;
    return (streamHints(b).seeders ?? 0) - (streamHints(a).seeders ?? 0);
  });
}

export const formatBytes = (n?: number) => (n === undefined ? '' : n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
export const formatSpeed = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB/s` : `${Math.round(n / 1e3)} KB/s`);
export function formatTime(s: number) {
  if (!Number.isFinite(s)) return '0:00';
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`;
}
