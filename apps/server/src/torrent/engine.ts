import './nativeGuard.js';
import WebTorrent, { type Torrent, type TorrentFile } from 'webtorrent';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { trackers } from './trackers.js';
import parseTorrent from 'parse-torrent';

const VIDEO_EXT = /\.(mp4|m4v|mkv|webm|avi|mov|ts|wmv|flv|mpg|mpeg)$/i;
const IDLE_MS = 10 * 60_000; // drop torrents nobody watched for 10 minutes
const READY_TIMEOUT_MS = 45_000;

export interface AddInput { infoHash?: string; magnet?: string; torrentUrl?: string; sources?: string[]; /** a .torrent file from the user's device, base64 */ torrentFile?: string }

interface Entry { torrent: Torrent; lastUsed: number; ready: Promise<Torrent> }

/**
 * Wraps WebTorrent with the tuning that makes playback start fast:
 *  - many connections + DHT + public trackers for quick peer discovery
 *  - peers over TCP, like Stremio's engine. WebTorrent's uTP mode tries each peer over uTP up to
 *    4 times (5 s timeouts plus 1 s/5 s/15 s backoff) before falling back to TCP, so a peer that
 *    doesn't answer uTP costs ~40 s: playback crawled at the start and the player gave up on good sources.
 *  - everything deselected; only the file being watched is fetched
 *  - the first and last pieces of a file are marked critical (container headers, mp4 moov atom)
 *  - range reads use createReadStream, which prioritises pieces right at the playhead
 */
/**
 * Small cloud servers (Render's free tier has a tenth of a CPU) spent it all checking pieces
 * downloaded at 7 MB/s, and sent the video on to viewers at ~110 KB/s, less than a 1080p film
 * needs. There, download is capped well above what playback needs, with fewer peer connections,
 * so the CPU is left to serve the video. A computer running Moto keeps the full speed.
 * TORRENT_DOWNLOAD_LIMIT (bytes/s, -1 = none) and TORRENT_MAX_CONNS override.
 */
const SMALL_SERVER = Boolean(process.env.RENDER) || process.env.TORRENT_PROFILE === 'light';
const LIGHT = {
  downloadLimit: Number(process.env.TORRENT_DOWNLOAD_LIMIT ?? (SMALL_SERVER ? 3 * 1024 * 1024 : -1)),
  maxConns: Number(process.env.TORRENT_MAX_CONNS ?? (SMALL_SERVER ? 40 : 150)),
};
if (SMALL_SERVER) console.log(`[torrent] small-server profile: download limit ${LIGHT.downloadLimit > 0 ? `${(LIGHT.downloadLimit / 1048576).toFixed(1)} MB/s` : 'none'}, ${LIGHT.maxConns} connections per torrent`);

class TorrentEngine {
  private client = new WebTorrent({ maxConns: LIGHT.maxConns, downloadLimit: LIGHT.downloadLimit, dht: true, utp: false, lsd: true, webSeeds: true });
  private entries = new Map<string, Entry>();

  constructor() {
    this.client.on('error', (e) => console.error('[torrent] client error:', (e as Error).message));
    setInterval(() => void this.sweep(), 60_000).unref();
    void mkdir(config.cacheDir, { recursive: true }).then(() => this.evictCache());
  }

  private toId(input: AddInput): string | Buffer {
    if (input.torrentFile) {
      const buf = Buffer.from(input.torrentFile, 'base64');
      if (!buf.length || buf[0] !== 0x64 /* 'd' — bencoded dictionary */) throw new Error('That is not a .torrent file');
      return buf;
    }
    if (input.magnet) return input.magnet;
    if (input.torrentUrl) return input.torrentUrl;
    if (input.infoHash && /^[a-f0-9]{40}$/i.test(input.infoHash)) return `magnet:?xt=urn:btih:${input.infoHash.toLowerCase()}`;
    throw new Error('A valid infoHash, magnet or torrentUrl is required');
  }

  async add(input: AddInput): Promise<Torrent> {
    if (input.torrentFile) {
      // learn the info hash first, so opening the same .torrent twice reuses it
      const parsed = await parseTorrent(Buffer.from(input.torrentFile, 'base64')).catch(() => null);
      if (!parsed?.infoHash) throw new Error('That is not a .torrent file');
      input = { ...input, infoHash: parsed.infoHash };
    }
    const key = (input.infoHash ?? input.magnet?.match(/btih:([a-f0-9]{40})/i)?.[1])?.toLowerCase();
    if (key && this.entries.has(key)) return this.touch(key);

    const announce = [
      ...trackers(),
      ...(input.sources ?? []).filter((s) => s.startsWith('tracker:')).map((s) => s.slice(8)),
    ];
    const existing = key ? await this.client.get(key) : null;
    const torrent = existing ?? this.client.add(this.toId(input), { path: config.cacheDir, announce, deselect: true });
    if (!existing) this.timeStart(torrent);

    const ready = new Promise<Torrent>((resolve, reject) => {
      if (torrent.ready) return resolve(torrent);
      const timer = setTimeout(() => reject(new Error('Timed out finding peers for this torrent')), READY_TIMEOUT_MS);
      torrent.once('ready', () => { clearTimeout(timer); resolve(torrent); });
      torrent.once('error', (e) => { clearTimeout(timer); reject(e); });
    }).then((t) => {
      // Fetch nothing until a file is actually requested.
      t.files.forEach((f) => f.deselect());
      if (t.pieces.length) t.deselect(0, t.pieces.length - 1);
      return t;
    });

    const waitHash = await new Promise<string>((resolve, reject) => {
      if (torrent.infoHash) return resolve(torrent.infoHash);
      torrent.once('infoHash', () => resolve(torrent.infoHash));
      torrent.once('error', reject);
    });

    const entry = { torrent, lastUsed: Date.now(), ready };
    this.entries.set(waitHash, entry);
    ready.catch(() => { this.entries.delete(waitHash); torrent.destroy(); });
    return ready;
  }

  /**
   * Log how long a new torrent takes to get going (first peer, file list, first video data), so
   * start-up time on real torrents shows in the server logs (on Render: the Logs tab).
   */
  private started = new WeakMap<Torrent, { at: number; firstByte?: boolean }>();
  private timeStart(t: Torrent) {
    const at = Date.now();
    this.started.set(t, { at });
    const secs = () => ((Date.now() - at) / 1000).toFixed(1);
    const label = () => (t.name ? `"${t.name.slice(0, 60)}"` : (t.infoHash ?? '').slice(0, 8));
    t.once('wire', () => console.log(`[torrent] ${label()}: first peer after ${secs()} s`));
    t.once('ready', () => console.log(`[torrent] ${label()}: file list after ${secs()} s (${t.numPeers} peers)`));
  }
  /** Called when video data first leaves for a player. */
  firstByte(t: Torrent) {
    const s = this.started.get(t);
    if (!s || s.firstByte) return;
    s.firstByte = true;
    console.log(`[torrent] "${(t.name ?? '').slice(0, 60)}": first video data sent after ${((Date.now() - s.at) / 1000).toFixed(1)} s (${t.numPeers} peers, ${Math.round(t.downloadSpeed / 1024)} KB/s)`);
  }

  private async touch(infoHash: string) {
    const e = this.entries.get(infoHash)!;
    e.lastUsed = Date.now();
    return e.ready;
  }

  async get(infoHash: string, sources?: string[]) {
    return this.add({ infoHash, sources });
  }

  /** Pick a file: explicit index, else the largest video file. */
  pickFile(t: Torrent, fileIdx?: number): { file: TorrentFile; index: number } {
    if (fileIdx !== undefined && fileIdx >= 0 && t.files[fileIdx]) return { file: t.files[fileIdx], index: fileIdx };
    let index = 0;
    t.files.forEach((f, i) => {
      const best = t.files[index];
      const score = (x: TorrentFile) => (VIDEO_EXT.test(x.name) ? x.length : x.length / 1000);
      if (score(f) > score(best)) index = i;
    });
    return { file: t.files[index], index };
  }

  /** Focus bandwidth on one file and pre-fetch its head and tail so the player can start instantly. */
  focus(t: Torrent, file: TorrentFile) {
    for (const f of t.files) if (f !== file) f.deselect();
    file.select();
    const pl = t.pieceLength;
    const first = Math.floor(file.offset / pl);
    const last = Math.floor((file.offset + file.length - 1) / pl);
    const headPieces = Math.max(1, Math.ceil((4 * 1024 * 1024) / pl)); // ~4 MB head
    const tailPieces = Math.max(1, Math.ceil((1 * 1024 * 1024) / pl)); // ~1 MB tail (moov atom / cues)
    t.critical(first, Math.min(last, first + headPieces));
    t.critical(Math.max(first, last - tailPieces), last);
  }

  stats(t: Torrent, file?: TorrentFile) {
    return {
      infoHash: t.infoHash,
      name: t.name,
      peers: t.numPeers,
      downloadSpeed: t.downloadSpeed,
      uploadSpeed: t.uploadSpeed,
      progress: file ? file.progress : t.progress,
      downloaded: file ? file.downloaded : t.downloaded,
      files: t.files.map((f, i) => ({ index: i, name: f.name, path: f.path, length: f.length, isVideo: VIDEO_EXT.test(f.name) })),
    };
  }

  list() {
    return [...this.entries.values()].filter((e) => e.torrent.ready).map((e) => this.stats(e.torrent));
  }

  async remove(infoHash: string) {
    const e = this.entries.get(infoHash);
    if (!e) return;
    this.entries.delete(infoHash);
    await new Promise<void>((r) => e.torrent.destroy({}, () => r()));
  }

  private async sweep() {
    const now = Date.now();
    for (const [hash, e] of this.entries) if (now - e.lastUsed > IDLE_MS) await this.remove(hash);
    await this.evictCache();
  }

  /** Keep the on-disk cache under CACHE_MAX_GB by deleting the oldest torrents not in use. */
  private async evictCache() {
    try {
      const names = await readdir(config.cacheDir);
      const active = new Set([...this.entries.values()].map((e) => e.torrent.name));
      const items = await Promise.all(names.map(async (n) => {
        const p = join(config.cacheDir, n);
        return { n, p, size: await dirSize(p), mtime: (await stat(p)).mtimeMs };
      }));
      let total = items.reduce((s, i) => s + i.size, 0);
      for (const it of items.sort((a, b) => a.mtime - b.mtime)) {
        if (total <= config.cacheMaxBytes) break;
        if (active.has(it.n)) continue;
        await rm(it.p, { recursive: true, force: true });
        total -= it.size;
      }
    } catch { /* cache dir missing or unreadable: nothing to evict */ }
  }
}

async function dirSize(p: string): Promise<number> {
  const s = await stat(p);
  if (!s.isDirectory()) return s.size;
  const children = await readdir(p);
  const sizes = await Promise.all(children.map((c) => dirSize(join(p, c))));
  return sizes.reduce((a, b) => a + b, 0);
}

export const engine = new TorrentEngine();
