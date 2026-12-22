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

const mse = (type: string) => {
  try { return typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(type); } catch { return false; }
};
const support = {
  hevc: () => mse('video/mp4; codecs="hvc1.1.6.L120.90"'),
  hevc10: () => mse('video/mp4; codecs="hvc1.2.4.L120.90"'),
  av1: () => mse('video/mp4; codecs="av01.0.08M.08"'),
  av110: () => mse('video/mp4; codecs="av01.0.08M.10"'),
  vp9: () => mse('video/mp4; codecs="vp09.00.10.08"'),
};

/** Can this browser show video in this codec (as reported by ffprobe)? */
export function canDecodeVideo(codec?: string, pixFmt?: string): boolean {
  if (!codec) return true;
  const tenBit = /10|12/.test(pixFmt ?? '');
  switch (codec) {
    case 'h264': return !tenBit; // Hi10P H.264 isn't supported by any browser
    case 'hevc': return tenBit ? support.hevc10() : support.hevc();
    case 'av1': return tenBit ? support.av110() : support.av1();
    case 'vp9': case 'vp8': return support.vp9();
    default: return false; // mpeg4/xvid, mpeg2, vc1…
  }
}

/** Guess from the release name whether the browser can show the picture without conversion. */
export function browserCanPlay(s: Pick<SourcedStream, 'name' | 'title' | 'description' | 'behaviorHints'>): boolean {
  const text = `${s.name ?? ''} ${s.title ?? ''} ${s.description ?? ''} ${s.behaviorHints?.filename ?? ''} ${s.behaviorHints?.bingeGroup ?? ''}`;
  const tenBit = /10.?bit|hdr|\bdv\b|dolby.?vision/i.test(text);
  if (/\b(x265|h\.?265|hevc)\b/i.test(text)) return tenBit ? support.hevc10() : support.hevc();
  if (/\bav1\b/i.test(text)) return tenBit ? support.av110() : support.av1();
  if (/\b(xvid|divx)\b/i.test(text)) return false;
  // Dolby Vision without an HDR10 fallback shows green/purple pictures in browsers
  if (/\b(dv|dovi|dolby.?vision)\b/i.test(text) && !/hdr/i.test(text)) return false;
  return true;
}

/** HEVC, AV1 or 10-bit: browsers may claim support and still show no picture. */
const riskyCodec = (s: SourcedStream) => /\b(x265|h\.?265|hevc|av1)\b|10.?bit/i.test(`${s.name ?? ''} ${s.title ?? ''} ${s.description ?? ''} ${s.behaviorHints?.filename ?? ''}`);

/**
 * Rank streams for the fastest good start:
 *  1. formats this browser can show without conversion
 *  2. torrents with enough seeders (10+) to stream smoothly
 *  3. preferred quality (then nearest lower, then higher), H.264 before HEVC/AV1
 *  4. direct/HLS before P2P (no peer discovery delay)
 *  5. on a slow connection (same quality): MP4/WebM files, which Moto can save ahead on the device,
 *     then smaller files; otherwise more seeders
 * The quality itself is never lowered for a slow connection: Moto loads ahead instead.
 */
/** Dubbed or foreign-language release with no English audio (Torrentio lists audio languages as flags). */
function foreignOnly(s: SourcedStream): boolean {
  const text = `${s.name ?? ''} ${s.title ?? ''} ${s.behaviorHints?.filename ?? ''}`;
  if (/🇬🇧|🇺🇸|\beng(lish)?\b/i.test(text)) return false;
  return /[\u0400-\u04FF]/.test(text) // Cyrillic titles
    || /\p{Regional_Indicator}{2}/u.test(text) // language flags, none of them English
    || /\b(dual|lat(ino)?|castellano|vostfr|truefrench|french|ita|rus|nordic|hindi|tamil|telugu|dublado)\b/i.test(text);
}

/** The file plays without conversion (MP4/WebM), so it can be loaded ahead while playing. */
export const webReadyFile = (s: SourcedStream) => /\.(mp4|m4v|webm)\b/i.test(`${s.behaviorHints?.filename ?? ''} ${s.title ?? ''}`) || /\bYTS\b/.test(s.title ?? '');

export function rankStreams(streams: SourcedStream[], preferred: Quality, net: { bandwidth?: number } = {}) {
  const pIdx = QUALITY_ORDER.indexOf(preferred);
  const dist = (q: Quality) => {
    const i = QUALITY_ORDER.indexOf(q);
    if (q === 'Unknown') return 50;
    return i >= pIdx ? i - pIdx : (pIdx - i) * 3; // prefer stepping down over stepping up (bandwidth)
  };
  const playable = new Map(streams.map((s) => [s, browserCanPlay(s)]));
  // Torrents with very few seeders crawl: rank them after healthy ones of any nearby quality
  const healthy = (s: SourcedStream) => !isTorrent(s) || (streamHints(s).seeders ?? 10) >= 10;
  const slow = net.bandwidth !== undefined && net.bandwidth < 6e6;
  return [...streams].sort((a, b) => {
    const c = Number(playable.get(b)) - Number(playable.get(a));
    if (c) return c;
    const h = Number(healthy(b)) - Number(healthy(a));
    if (h) return h;
    const d = dist(qualityOf(a)) - dist(qualityOf(b));
    if (d) return d;
    // Same quality: releases in English (or with English audio) before dubbed/foreign-only ones
    const l = Number(foreignOnly(a)) - Number(foreignOnly(b));
    if (l) return l;
    // H.264 plays everywhere; HEVC/AV1 support claims are often wrong
    const r = Number(riskyCodec(a)) - Number(riskyCodec(b));
    if (r) return r;
    const t = Number(isTorrent(a)) - Number(isTorrent(b));
    if (t) return t;
    if (slow) {
      const w = Number(webReadyFile(b)) - Number(webReadyFile(a));
      if (w) return w;
      // a clearly lighter file (25%+ smaller) loads ahead sooner; small differences don't matter
      const sa = streamHints(a).bytes, sb = streamHints(b).bytes;
      if (sa && sb && Math.min(sa, sb) < Math.max(sa, sb) * 0.75) return sa - sb;
    }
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

/**
 * Order for the stream list: highest quality first (4K, 1080p, 720p, 480p, other), and within each
 * quality the most peers first. Direct links (no peers to count) come before torrents of the same
 * quality. The Play button still uses rankStreams, which picks what suits the connection.
 */
export function listOrder(streams: SourcedStream[]): SourcedStream[] {
  const tier = (s: SourcedStream) => { const i = QUALITY_ORDER.indexOf(qualityOf(s)); return i < 0 ? QUALITY_ORDER.length : i; };
  const peers = (s: SourcedStream) => (isTorrent(s) ? streamHints(s).seeders ?? 0 : Number.MAX_SAFE_INTEGER);
  return [...streams].sort((a, b) => tier(a) - tier(b) || peers(b) - peers(a));
}
