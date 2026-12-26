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
export const riskyCodec = (s: SourcedStream) => /\b(x265|h\.?265|hevc|av1)\b|10.?bit/i.test(`${s.name ?? ''} ${s.title ?? ''} ${s.description ?? ''} ${s.behaviorHints?.filename ?? ''}`);

/**
 * Rank streams for the fastest good start:
 *  1. formats this browser can show without conversion
 *  2. torrents with enough seeders (10+) to stream smoothly
 *  3. preferred quality (then nearest lower, then higher), H.264 before HEVC/AV1
 *  4. direct/HLS before P2P (no peer discovery delay)
 *  5. on a slow connection (same quality): MP4/WebM files, which Ember can save ahead on the device,
 *     then smaller files; otherwise more seeders
 * When the connection is known, files it can keep up with come first (the best quality that fits),
 * unless the person chose to keep full quality and wait.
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

/** Typical bitrates (bits/s) when a file's size isn't listed. */
const TYPICAL_RATE: Partial<Record<Quality, number>> = { '4K': 16e6, '1080p': 5e6, '720p': 2.5e6, '480p': 1.2e6, SD: 1e6 };

/** "2h 10min", "45 min", "132" (minutes) → seconds. */
export function runtimeSeconds(runtime?: string | number, type?: string): number {
  if (typeof runtime === 'number' && runtime > 0) return runtime * 60;
  const t = String(runtime ?? '');
  const h = Number(t.match(/(\d+)\s*h/i)?.[1] ?? 0);
  const m = Number(t.match(/(\d+)\s*m/i)?.[1] ?? (/^\s*\d+\s*$/.test(t) ? t : 0));
  const secs = (h * 60 + m) * 60;
  return secs > 300 ? secs : type === 'series' ? 45 * 60 : 110 * 60;
}

/** Roughly how fast the connection must be (bits/s) to play this file without stopping. */
export function neededRate(s: SourcedStream, runtimeSec: number): number | undefined {
  const bytes = streamHints(s).bytes;
  if (bytes && runtimeSec > 0) return (bytes * 8) / runtimeSec;
  return TYPICAL_RATE[qualityOf(s)];
}

/** Usable share of the measured speed: torrents and conversion need some headroom. */
export const HEADROOM = 0.8;

export function rankStreams(streams: SourcedStream[], preferred: Quality, net: { bandwidth?: number; runtimeSec?: number; keepQuality?: boolean } = {}) {
  const pIdx = QUALITY_ORDER.indexOf(preferred);
  const dist = (q: Quality) => {
    const i = QUALITY_ORDER.indexOf(q);
    if (q === 'Unknown') return 50;
    return i >= pIdx ? i - pIdx : (pIdx - i) * 3; // prefer stepping down over stepping up (bandwidth)
  };
  const playable = new Map(streams.map((s) => [s, browserCanPlay(s)]));
  // Torrents with very few seeders crawl: rank them after healthy ones of any nearby quality
  const healthy = (s: SourcedStream) => !isTorrent(s) || (streamHints(s).seeders ?? 10) >= 10;
  // How well a torrent can deliver: a big swarm starts in seconds and keeps up; a small one
  // crawls however good the connection is, so a strong swarm goes before a lighter or nicer file
  const swarm = (s: SourcedStream) => {
    if (!isTorrent(s)) return 2;
    const n = streamHints(s).seeders ?? 20;
    return n >= 50 ? 2 : n >= 15 ? 1 : 0;
  };
  const slow = net.bandwidth !== undefined && net.bandwidth < 6e6;
  // Fit to the connection: what it can keep up with first; if nothing fits, the lightest first
  const adapt = net.bandwidth !== undefined && !net.keepQuality && !(preferred === 'Live');
  const runtime = net.runtimeSec ?? 110 * 60;
  const rate = new Map(streams.map((s) => [s, neededRate(s, runtime)]));
  const budget = (net.bandwidth ?? Infinity) * HEADROOM;
  // Only a safe pick counts as fitting: a small AV1/HEVC or dubbed-only file must not jump ahead
  // of a good H.264 release just for being light (it often won't start, or plays the wrong language)
  const fits = (s: SourcedStream) => (rate.get(s) ?? 0) <= budget && !riskyCodec(s) && !foreignOnly(s);
  return [...streams].sort((a, b) => {
    const c = Number(playable.get(b)) - Number(playable.get(a));
    if (c) return c;
    const h = Number(healthy(b)) - Number(healthy(a));
    if (h) return h;
    // never a foreign-only or risky-codec file just for a bigger swarm
    if (riskyCodec(a) === riskyCodec(b) && foreignOnly(a) === foreignOnly(b)) {
      const sw = swarm(b) - swarm(a);
      if (sw) return sw;
    }
    if (adapt) {
      const f = Number(fits(b)) - Number(fits(a));
      if (f) return f;
      if (!fits(a) && !fits(b)) {
        const ra = rate.get(a) ?? Infinity, rb = rate.get(b) ?? Infinity;
        if (Math.min(ra, rb) < Math.max(ra, rb) * 0.85) return ra - rb;
      }
    }
    const d = dist(qualityOf(a)) - dist(qualityOf(b));
    if (d) return d;
    // Same quality: releases in English (or with English audio) before dubbed/foreign-only ones
    const l = Number(foreignOnly(a)) - Number(foreignOnly(b));
    if (l) return l;
    // H.264 plays everywhere; HEVC/AV1 support claims are often wrong
    const r = Number(riskyCodec(a)) - Number(riskyCodec(b));
    if (r) return r;
    // MP4 starts at once in every browser; MKV often needs its end fetched first, or a remux
    const wr = Number(webReadyFile(b)) - Number(webReadyFile(a));
    if (wr) return wr;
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
