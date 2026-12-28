/**
 * Load ahead: while a movie or episode plays, fetch the rest of it from the playhead to the end as
 * fast as the connection allows, into the browser's temporary storage for this app. The service
 * worker (public/sw.js) plays from those pieces, so weak Wi-Fi only delays the start, never the middle.
 *
 * Phones and TVs keep only a rolling window (DEVICE_BUDGET) ahead of the playhead and drop what was
 * already watched, so a film never fills the device; computers with room load the whole film.
 *
 * Temporary only: pieces are deleted as soon as the player closes or switches stream, and anything
 * left behind (a crash, a closed tab) is wiped the next time the app opens. Nothing is kept as a
 * download, and only the title being watched is ever held.
 *
 * Works for files the browser plays directly (MP4/WebM served with byte ranges).
 */

export const MEDIA_CACHE = 'moto-media-v1';
export const CHUNK = 2 * 1024 * 1024; // must match sw.js
const WORKERS = 2;
/** Most a phone or TV holds at once: ~10–20 minutes of an HD film. */
export const DEVICE_BUDGET = 300 * 1024 * 1024;
/** Pieces kept behind the playhead for a short rewind. */
const KEEP_BEHIND = 4;

/** The phone/TV window; localStorage 'ember.loadAheadMB' overrides it (testing, or a roomy TV box). */
function deviceBudget() {
  const mb = Number(localStorage.getItem('ember.loadAheadMB'));
  return mb >= 16 ? mb * 1024 * 1024 : DEVICE_BUDGET;
}

/** A phone, tablet or TV (the Android app, or a mobile browser): small storage, keep a window only. */
export function smallDevice(): boolean {
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return /Android|iPhone|iPad|iPod|Mobile|SmartTV|SMART-TV|Tizen|Web0S|AFT[A-Z]/i.test(navigator.userAgent);
}

const keyFor = (path: string, part: number | 'meta') => `/__media${path}/${part}`;

export interface LoadAheadStatus {
  total: number;
  /** bytes loaded ahead so far */
  loaded: number;
  /** download speed for this file, bytes/s */
  rate: number;
  done: boolean;
}

/** Needs Cache Storage and a service worker that controls the page (production builds). */
export const loadAheadAvailable = () => typeof caches !== 'undefined' && Boolean(navigator.serviceWorker?.controller);

/** Delete everything loaded ahead (called when the app starts, to clear anything left behind). */
export function clearLoadedAhead() {
  if (typeof caches !== 'undefined') void caches.delete(MEDIA_CACHE).catch(() => {});
}

export class LoadAhead {
  /** when the first rate measurement came in (set by the player) */
  runningSince?: number;
  private path: string;
  private cache!: Cache;
  private have = new Set<number>();
  private inflight = new Set<number>();
  private parts = 0;
  private total = 0;
  private cursor = 0;
  private limitParts = Infinity;
  private ctrl = new AbortController();
  private rate = 0;
  private stopped = false;

  /** Most bytes held at once (Infinity: the whole film when there is room). */
  readonly budget: number;

  constructor(private url: string, private onUpdate: (s: LoadAheadStatus) => void, budget = smallDevice() ? deviceBudget() : Infinity) {
    this.path = new URL(url, location.href).pathname;
    this.budget = budget;
    if (budget !== Infinity) this.limitParts = Math.max(8, Math.floor(budget / CHUNK));
  }

  /**
   * The playhead moved on (called every second while playing): slide the window along and, when
   * holding a limited window, delete what was already watched.
   */
  follow(byte: number) {
    if (!this.parts || this.limitParts === Infinity) return;
    const at = Math.floor(byte / CHUNK);
    if (at > this.cursor) this.cursor = at;
    const drop = [...this.have].filter((i) => i < at - KEEP_BEHIND || i >= at + this.limitParts + KEEP_BEHIND);
    if (!drop.length || this.have.size <= this.limitParts) return;
    for (const i of drop) this.have.delete(i);
    void Promise.all(drop.map((i) => this.cache?.delete(keyFor(this.path, i)))).catch(() => {});
  }

  get status(): LoadAheadStatus {
    return { total: this.total, loaded: Math.min(this.total, this.have.size * CHUNK), rate: this.rate, done: this.total > 0 && this.have.size >= this.parts };
  }

  /** Bytes loaded without a gap from this position onwards. */
  aheadOf(byte: number): number {
    if (!this.parts) return 0;
    let i = Math.floor(byte / CHUNK);
    while (i < this.parts && this.have.has(i)) i++;
    return Math.max(0, Math.min(this.total, i * CHUNK) - byte);
  }

  private pendingFrac = 0;
  /** Download from this point of the file on (0–1; called on start and after seeking). */
  seekFraction(f: number) {
    this.pendingFrac = Math.min(1, Math.max(0, f || 0));
    if (this.total) this.cursor = Math.floor((this.pendingFrac * this.total) / CHUNK);
  }

  stop() {
    this.stopped = true;
    this.ctrl.abort();
  }

  /** Stop and delete every piece of this title (the player closed or switched stream). */
  async clear() {
    this.stop();
    const cache = await caches.open(MEDIA_CACHE);
    const prefix = `/__media${this.path}/`;
    await Promise.all((await cache.keys()).filter((k) => new URL(k.url).pathname.startsWith(prefix)).map((k) => cache.delete(k)));
  }

  async start() {
    this.cache = await caches.open(MEDIA_CACHE);
    const metaKey = keyFor(this.path, 'meta');
    let meta = await (await this.cache.match(metaKey))?.json().catch(() => null) as { total: number; type: string; at: number } | null;
    if (!meta) {
      const head = await fetch(this.url, { method: 'HEAD', headers: { 'x-moto-prefetch': '1' }, signal: this.ctrl.signal });
      const total = Number(head.headers.get('content-length'));
      if (!head.ok || !total) return;
      meta = { total, type: head.headers.get('content-type') ?? 'video/mp4', at: Date.now() };
    }
    meta.at = Date.now();
    await this.cache.put(metaKey, new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));

    this.total = meta.total;
    this.parts = Math.ceil(this.total / CHUNK);
    const prefix = `/__media${this.path}/`;
    for (const k of await this.cache.keys()) {
      const p = new URL(k.url).pathname;
      if (p.startsWith(prefix)) { const n = Number(p.slice(prefix.length)); if (Number.isInteger(n)) this.have.add(n); }
    }
    // Not enough room for the whole file: keep a window ahead of the playhead instead
    const est = await navigator.storage?.estimate?.().catch(() => undefined);
    if (est?.quota) {
      const free = est.quota - (est.usage ?? 0);
      const missing = (this.parts - this.have.size) * CHUNK;
      if (free < missing * 1.1) this.limitParts = Math.min(this.limitParts, Math.max(8, Math.floor((free * 0.8) / CHUNK)));
    }
    this.seekFraction(this.pendingFrac);
    this.onUpdate(this.status);
    await Promise.all(Array.from({ length: WORKERS }, () => this.worker()));
  }

  private next(): number | undefined {
    const ok = (i: number) => !this.have.has(i) && !this.inflight.has(i);
    const end = Math.min(this.parts, this.cursor + this.limitParts);
    for (let i = this.cursor; i < end; i++) if (ok(i)) return i;
    if (this.limitParts !== Infinity) return undefined;
    for (let i = 0; i < this.cursor; i++) if (ok(i)) return i; // then the start (rewinds)
    return undefined;
  }

  private async worker() {
    while (!this.stopped) {
      const i = this.next();
      if (i === undefined) {
        if (this.status.done) return;
        await new Promise((r) => setTimeout(r, 1000)); // window full: wait for the playhead to move
        continue;
      }
      this.inflight.add(i);
      try {
        const key = keyFor(this.path, i);
        if (await this.cache.match(key)) { this.have.add(i); continue; } // the service worker fetched it already
        const start = i * CHUNK;
        const end = Math.min(this.total, start + CHUNK) - 1;
        const t0 = performance.now();
        const res = await fetch(this.url, { headers: { Range: `bytes=${start}-${end}`, 'x-moto-prefetch': '1' }, signal: this.ctrl.signal });
        if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (buf.byteLength !== end - start + 1) throw new Error('short read');
        const secs = (performance.now() - t0) / 1000;
        if (secs > 0) this.rate = this.rate ? this.rate * 0.7 + (buf.byteLength / secs) * 0.3 : buf.byteLength / secs;
        await this.cache.put(key, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }));
        this.have.add(i);
        this.onUpdate(this.status);
      } catch (e) {
        if (this.stopped) return;
        if ((e as Error).name === 'QuotaExceededError') { this.limitParts = Math.max(4, this.have.size); }
        await new Promise((r) => setTimeout(r, 2000)); // network hiccup: try again shortly
      } finally {
        this.inflight.delete(i);
      }
    }
  }
}
