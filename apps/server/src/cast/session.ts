/** One cast session per TV, whatever kind it is: play, pause, seek, stop and status. */
import { createRequire } from 'node:module';
import type { CastDevice } from './discover.js';
import { dlnaPause, dlnaPlay, dlnaResume, dlnaSeek, dlnaStatus, dlnaStop } from './dlna.js';

export interface MediaInfo { url: string; contentType: string; title: string; poster?: string; startAt: number }
export interface CastStatus { state: 'loading' | 'playing' | 'paused' | 'idle'; time: number; duration?: number }

// castv2-client is CommonJS without types
interface CcPlayer {
  load(media: object, opts: object, cb: (err: Error | null, status?: CcStatus) => void): void;
  play(cb: (err: Error | null) => void): void;
  pause(cb: (err: Error | null) => void): void;
  stop(cb: (err: Error | null) => void): void;
  seek(t: number, cb: (err: Error | null) => void): void;
  getStatus(cb: (err: Error | null, status?: CcStatus) => void): void;
}
interface CcStatus { playerState?: string; currentTime?: number; media?: { duration?: number } }
interface CcClient {
  connect(opts: { host: string; port: number }, cb: () => void): void;
  launch(app: unknown, cb: (err: Error | null, player: CcPlayer) => void): void;
  on(ev: 'error', cb: (e: Error) => void): void;
  close(): void;
}
const require = createRequire(import.meta.url);
const { Client, DefaultMediaReceiver } = require('castv2-client') as { Client: new () => CcClient; DefaultMediaReceiver: unknown };

interface CcSession { client: CcClient; player: CcPlayer }
const cc = new Map<string, CcSession>();

const call = <T = void>(fn: (cb: (err: Error | null, v?: T) => void) => void) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The TV did not answer')), 15_000);
    fn((err, v) => { clearTimeout(timer); if (err) reject(err); else resolve(v as T); });
  });

function closeCc(id: string) {
  const s = cc.get(id);
  cc.delete(id);
  try { s?.client.close(); } catch { /* closed */ }
}

async function ccPlay(d: CastDevice, media: MediaInfo) {
  closeCc(d.id);
  const client = new Client();
  client.on('error', () => closeCc(d.id));
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Could not reach the TV')), 10_000);
    client.connect({ host: d.host, port: d.port }, () => { clearTimeout(timer); resolve(); });
  });
  const player = await call<CcPlayer>((cb) => client.launch(DefaultMediaReceiver, cb));
  cc.set(d.id, { client, player });
  await call<CcStatus>((cb) => player.load({
    contentId: media.url,
    contentType: media.contentType,
    streamType: 'BUFFERED',
    metadata: { type: 0, metadataType: 0, title: media.title, images: media.poster ? [{ url: media.poster }] : [] },
  }, { autoplay: true, currentTime: media.startAt }, cb));
}

const ccOf = (d: CastDevice) => {
  const s = cc.get(d.id);
  if (!s) throw new Error('Nothing is playing on that TV');
  return s.player;
};

export async function castPlay(d: CastDevice, media: MediaInfo) {
  if (d.kind === 'chromecast') await ccPlay(d, media);
  else await dlnaPlay(d, media);
}

export async function castControl(d: CastDevice, action: 'play' | 'pause' | 'stop' | 'seek', t = 0) {
  if (d.kind === 'dlna') {
    if (action === 'play') return dlnaResume(d);
    if (action === 'pause') return dlnaPause(d);
    if (action === 'seek') return dlnaSeek(d, t);
    return dlnaStop(d);
  }
  if (action === 'stop') {
    const s = cc.get(d.id);
    if (s) await call((cb) => s.player.stop(cb)).catch(() => {});
    closeCc(d.id);
    return;
  }
  const p = ccOf(d);
  if (action === 'play') await call((cb) => p.play(cb));
  else if (action === 'pause') await call((cb) => p.pause(cb));
  else await call((cb) => p.seek(t, cb));
}

export async function castStatus(d: CastDevice): Promise<CastStatus> {
  if (d.kind === 'dlna') return dlnaStatus(d);
  const s = cc.get(d.id);
  if (!s) return { state: 'idle', time: 0 };
  const st = await call<CcStatus>((cb) => s.player.getStatus(cb));
  const ps = st?.playerState;
  return {
    state: ps === 'PLAYING' ? 'playing' : ps === 'PAUSED' ? 'paused' : ps === 'BUFFERING' ? 'loading' : 'idle',
    time: st?.currentTime ?? 0,
    duration: st?.media?.duration,
  };
}
