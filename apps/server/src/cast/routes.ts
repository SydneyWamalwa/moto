/**
 * Casting from the Ember app on a computer to a TV on the same network (Chromecast, Google TV,
 * DLNA smart TVs). The TV fetches the video straight from this computer's streaming server.
 * Only answers this computer and the local network; off on a cloud server, which can't see your TVs.
 */
import { Router, type Request, type Response, type NextFunction } from 'express';
import os from 'node:os';
import { findDevices, getDevice, type CastDevice } from './discover.js';
import { castControl, castPlay, castStatus, type MediaInfo } from './session.js';

export const castRouter = Router();

const CLOUD = Boolean(process.env.RENDER) || process.env.CAST === 'off';
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|fe80:|fc|fd)/i;

castRouter.use((req: Request, res: Response, next: NextFunction) => {
  if (CLOUD) return res.status(501).json({ error: 'Casting works from the Ember app on a computer on the same Wi-Fi as the TV' });
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  if (!PRIVATE.test(ip)) return res.status(403).json({ error: 'Casting is only available on your own network' });
  next();
});

castRouter.get('/devices', async (_req, res) => {
  const list = await findDevices();
  res.json(list.map((d) => ({ id: d.id, name: d.name, kind: d.kind, model: d.model })));
});

/** This computer's address on the TV's network (the TV can't use 127.0.0.1). */
function lanAddress(d: CastDevice): string | undefined {
  const mine = Object.values(os.networkInterfaces()).flat().filter((a): a is os.NetworkInterfaceInfo => Boolean(a && a.family === 'IPv4' && !a.internal));
  const same = mine.find((a) => {
    const mask = a.netmask.split('.').map(Number);
    const x = a.address.split('.').map(Number);
    const y = d.host.split('.').map(Number);
    return y.length === 4 && mask.every((m, i) => (x[i] & m) === (y[i] & m));
  });
  return (same ?? mine[0])?.address;
}

/** A converted cast starts the conversion at `offset`: the TV counts from there, and a seek restarts it. */
interface Live { media: MediaInfo; remux?: { base: string; query: string }; offset: number }
const sessions = new Map<string, Live>();
const remuxMedia = (r: { base: string; query: string }, at: number) => `${r.base}/remux?t=${Math.floor(at)}${r.query ? `&${r.query}` : ''}`;

const TYPES: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', ts: 'video/mp2t', mov: 'video/quicktime' };

castRouter.post('/play', async (req, res) => {
  const { device, path, title, poster, startAt, fileName } = (req.body ?? {}) as { device?: string; path?: string; title?: string; poster?: string; startAt?: number; fileName?: string };
  const d = device ? getDevice(device) : undefined;
  if (!d) return res.status(404).json({ error: 'That TV is no longer on the network. Look again.' });
  // only this server's own torrent streams
  if (!path || !/^\/api\/torrent\/[a-f0-9]{40}\/-?\d+(\?[^#]*)?$/i.test(path)) return res.status(400).json({ error: 'Nothing to cast' });
  const ip = lanAddress(d);
  if (!ip) return res.status(500).json({ error: 'This computer is not on a network the TV can reach' });
  const base = `http://${ip}:${req.socket.localPort}`;
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
  const at = Math.max(0, Number(startAt) || 0);
  const media: MediaInfo = { url: `${base}${path}`, contentType: TYPES[ext] ?? 'video/mp4', title: String(title ?? 'Ember'), poster: typeof poster === 'string' && /^https?:/.test(poster) ? poster : undefined, startAt: at };
  const live: Live = { media, offset: 0 };
  // Chromecast plays MP4 and WebM; other files go out converted to MP4, starting at the right moment
  if (d.kind === 'chromecast' && !['mp4', 'm4v', 'webm'].includes(ext)) {
    const [p, q = ''] = path.split('?');
    live.remux = { base: `${base}${p}`, query: q };
    live.offset = Math.floor(at);
    Object.assign(media, { url: remuxMedia(live.remux, at), contentType: 'video/mp4', startAt: 0 });
  }
  try {
    await castPlay(d, media);
    sessions.set(d.id, live);
    res.json({ ok: true, device: { id: d.id, name: d.name, kind: d.kind } });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message || 'The TV did not start the video' });
  }
});

castRouter.post('/:id/control', async (req, res) => {
  const d = getDevice(req.params.id);
  if (!d) return res.status(404).json({ error: 'That TV is no longer on the network' });
  const { action, t } = (req.body ?? {}) as { action?: string; t?: number };
  if (!['play', 'pause', 'stop', 'seek'].includes(action ?? '')) return res.status(400).json({ error: 'Unknown action' });
  const live = sessions.get(d.id);
  const to = Math.max(0, Number(t) || 0);
  try {
    if (action === 'seek' && live?.remux) {
      // a converted stream can't jump: start the conversion again from there
      live.offset = Math.floor(to);
      await castPlay(d, { ...live.media, url: remuxMedia(live.remux, to), startAt: 0 });
    } else {
      await castControl(d, action as 'play' | 'pause' | 'stop' | 'seek', to);
    }
    if (action === 'stop') sessions.delete(d.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

castRouter.get('/:id/status', async (req, res) => {
  const d = getDevice(req.params.id);
  if (!d) return res.status(404).json({ error: 'That TV is no longer on the network' });
  try {
    const s = await castStatus(d);
    const offset = sessions.get(d.id)?.offset ?? 0;
    res.json({ ...s, time: s.time + offset, duration: offset && s.duration ? s.duration + offset : s.duration });
  } catch (e) { res.status(502).json({ error: (e as Error).message }); }
});
