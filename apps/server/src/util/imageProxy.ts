import { Router } from 'express';

/**
 * Image proxy so the web app can draw posters and photos onto a <canvas> (share cards, Replay)
 * without CORS "tainting". Only images, only http(s), size-limited, cached by the browser for a day.
 */
export const imageRouter = Router();
const MAX_BYTES = 8 * 1024 * 1024;

imageRouter.get('/', async (req, res) => {
  const url = String(req.query.url ?? '');
  if (!/^https?:\/\//.test(url)) return res.status(400).end();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Ember/0.1' } });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.startsWith('image/')) return res.status(415).end();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) return res.status(413).end();
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(buf);
  } catch {
    res.status(502).end();
  }
});
