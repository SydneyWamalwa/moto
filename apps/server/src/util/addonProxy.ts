import { Router } from 'express';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Fallback for addon requests the browser can't make itself: addons that don't send CORS headers
 * (Comet, many self-hosted ones), or plain-http addons on an https page. The app asks the addon
 * directly first and only comes here when that fails.
 *
 * Only addon resources are forwarded (manifest/catalog/meta/stream/subtitles JSON), only to public
 * hosts, with a size and time limit.
 */
const RESOURCE = /\/(manifest\.json|(catalog|meta|stream|subtitles|addon_catalog)\/[^?#]+\.json)$/;
const MAX_BYTES = 8 * 1024 * 1024;

const privateV4 = (ip: string) => /^(0\.|10\.|127\.|169\.254\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
const privateV6 = (ip: string) => ip === '::1' || ip === '::' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || /^::ffff:/i.test(ip) && privateV4(ip.replace(/^::ffff:/i, ''));

async function publicHost(host: string) {
  const h = host.replace(/^\[|\]$/g, '');
  if (/^localhost$/i.test(h) || h.endsWith('.local') || h.endsWith('.internal')) return false;
  const ips = isIP(h) ? [h] : (await lookup(h, { all: true })).map((a) => a.address);
  return ips.length > 0 && ips.every((ip) => (isIP(ip) === 6 ? !privateV6(ip) : !privateV4(ip)));
}

export const addonProxyRouter = Router();

addonProxyRouter.get('/', async (req, res) => {
  let target: URL;
  try { target = new URL(String(req.query.url ?? '')); } catch { return res.status(400).json({ error: 'Bad url' }); }
  if (!/^https?:$/.test(target.protocol) || !RESOURCE.test(target.pathname)) return res.status(400).json({ error: 'Only addon resources can be fetched' });
  try {
    // follow redirects by hand so each hop is checked against private addresses
    let r: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      if (!/^https?:$/.test(target.protocol)) return res.status(400).json({ error: 'Only http(s) addons' });
      if (!(await publicHost(target.hostname).catch(() => false))) return res.status(403).json({ error: `${target.hostname} is not allowed or can't be resolved` });
      r = await fetch(target, { redirect: 'manual', headers: { Accept: 'application/json', 'User-Agent': 'Ember/0.1 (+addon proxy)' }, signal: AbortSignal.timeout(25_000) });
      const loc = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
      if (!loc) break;
      target = new URL(loc, target);
      r = null;
    }
    if (!r) return res.status(502).json({ error: 'Too many redirects' });
    const len = Number(r.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return res.status(502).json({ error: 'Addon response too large' });
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > MAX_BYTES) return res.status(502).json({ error: 'Addon response too large' });
    res.status(r.status);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', r.ok ? 'public, max-age=300' : 'no-store');
    res.end(body);
  } catch (e) {
    res.status(502).json({ error: `Couldn't reach the addon: ${(e as Error).message}` });
  }
});
