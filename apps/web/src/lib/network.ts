import { serverUrl } from './server';

/**
 * How fast is the link between this device and the Ember server right now?
 * Combines a short speed test, what the player measures while streaming, and the browser's
 * own hints (Data Saver, 2G/3G), so Ember can pick streams the connection can keep up with.
 */

interface NetInfo { downlink?: number; effectiveType?: string; saveData?: boolean; addEventListener?: (t: string, f: () => void) => void }
const conn = (): NetInfo | undefined => (navigator as Navigator & { connection?: NetInfo }).connection;

const KEY = 'moto.bandwidth';
const FRESH_MS = 10 * 60_000;
interface Sample { bps: number; at: number }

function load(): Sample | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
let sample: Sample | null = load();

/** Blend a new measurement into the estimate (bits per second). Low readings count fully at once. */
export function reportBandwidth(bps: number) {
  if (!Number.isFinite(bps) || bps <= 0) return;
  const prev = sample && Date.now() - sample.at < FRESH_MS ? sample.bps : bps;
  const next = bps < prev ? bps : prev * 0.6 + bps * 0.4; // fall fast, recover slowly
  sample = { bps: next, at: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(sample));
}

/** Best current estimate in bits/s, or undefined when nothing is known. */
export function bandwidth(): number | undefined {
  const c = conn();
  const hinted = c?.downlink ? c.downlink * 1e6 : undefined; // Chrome caps this at 10 Mbps
  const measured = sample && Date.now() - sample.at < FRESH_MS ? sample.bps : undefined;
  if (measured && hinted) return Math.min(measured, hinted >= 10e6 ? Infinity : hinted * 1.5);
  return measured ?? hinted;
}

/** The browser or the person asked to save data, or the network is 2G/3G. */
export function constrained(): boolean {
  const c = conn();
  return Boolean(c?.saveData) || /(^|-)(2g|3g)$/.test(c?.effectiveType ?? '');
}

let testing: Promise<number | undefined> | null = null;
/** Download ~512 KB from the Ember server to measure the link. Reuses a recent result. */
export function measureBandwidth(): Promise<number | undefined> {
  if (sample && Date.now() - sample.at < FRESH_MS) return Promise.resolve(sample.bps);
  testing ??= (async () => {
    try {
      const bytes = 512 * 1024;
      const r = await fetch(`${serverUrl()}/api/speed?bytes=${bytes}&r=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      // Time the download only, not the wait for the first byte (a sleeping free server can take 30 s+)
      const t0 = performance.now();
      const got = r.ok ? (await r.arrayBuffer()).byteLength : 0;
      const secs = (performance.now() - t0) / 1000;
      if (got > 64 * 1024 && secs > 0.02) reportBandwidth((got * 8) / secs);
    } catch {
      /* unknown: keep the last estimate rather than guessing */
    } finally {
      testing = null;
    }
    return bandwidth();
  })();
  return testing;
}

/** Re-check when the browser says the network changed (e.g. Wi-Fi to mobile data). */
conn()?.addEventListener?.('change', () => { sample = null; localStorage.removeItem(KEY); });
