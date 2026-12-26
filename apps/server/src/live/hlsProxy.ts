import { Router } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Live TV proxy. Many free-to-air channel streams lack CORS headers, need a Referer/User-Agent,
 * or are plain http (blocked on https pages). This proxy fixes all three and rewrites playlists
 * so every segment also flows through it. Segments are streamed straight through, never buffered,
 * so it adds almost no latency.
 */
export const hlsRouter = Router();

const PLAYLIST = /mpegurl|vnd\.apple|x-mpegURL/i;

function proxied(url: string, headers: string | undefined) {
  return `/api/hls?url=${encodeURIComponent(url)}${headers ? `&h=${headers}` : ''}`;
}

export function rewritePlaylist(body: string, base: string, headers?: string) {
  return body.split('\n').map((line) => {
    const l = line.trim();
    if (!l) return line;
    if (l.startsWith('#')) {
      // Rewrite URI="..." attributes (keys, media playlists, maps)
      return line.replace(/URI="([^"]+)"/g, (_m, u) => `URI="${proxied(new URL(u, base).href, headers)}"`);
    }
    return proxied(new URL(l, base).href, headers);
  }).join('\n');
}

hlsRouter.get('/', async (req, res) => {
  const url = String(req.query.url ?? '');
  if (!/^https?:\/\//.test(url)) return res.status(400).json({ error: 'url required' });
  const h = req.query.h ? String(req.query.h) : undefined;
  let extra: Record<string, string> = {};
  if (h) { try { extra = JSON.parse(Buffer.from(h, 'base64url').toString()); } catch { /* ignore */ } }

  const headers: Record<string, string> = { 'User-Agent': extra['User-Agent'] ?? 'Mozilla/5.0 Ember/0.1', ...extra };
  if (req.headers.range) headers.Range = req.headers.range;

  let upstream: Response;
  try {
    upstream = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  } catch (e) {
    return res.status(502).json({ error: (e as Error).message });
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.status(upstream.status);
  const type = upstream.headers.get('content-type') ?? '';
  const isPlaylist = PLAYLIST.test(type) || /\.m3u8?(\?|$)/i.test(upstream.url);

  if (isPlaylist) {
    const text = await upstream.text();
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-cache');
    return res.send(rewritePlaylist(text, upstream.url, h));
  }
  for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(k);
    if (v) res.setHeader(k, v);
  }
  if (!upstream.body) return res.end();
  try {
    await pipeline(Readable.fromWeb(upstream.body as import('node:stream/web').ReadableStream), res);
  } catch { /* viewer switched channel */ }
});
