/**
 * Finds TVs on the same network as this computer:
 *  - Chromecast, Google TV and Android TVs with Cast built in, over mDNS (_googlecast._tcp)
 *  - DLNA media renderers, which most Samsung, LG, Sony, Philips and Hisense smart TVs are, over SSDP
 */
import dgram from 'node:dgram';
import os from 'node:os';
import mdns from 'multicast-dns';

export type CastKind = 'chromecast' | 'dlna';
export interface CastDevice {
  id: string;
  name: string;
  kind: CastKind;
  model?: string;
  host: string;
  port: number;
  /** DLNA: where to send AVTransport commands */
  controlUrl?: string;
  seen: number;
}

const devices = new Map<string, CastDevice>();
const FORGET_MS = 5 * 60_000;

let searching: Promise<void> | null = null;
let lastSearch = 0;

/** Look for TVs (at most every 10 s) and return what's known, newest first. */
export async function findDevices(waitMs = 3000): Promise<CastDevice[]> {
  if (!searching && Date.now() - lastSearch > 10_000) {
    lastSearch = Date.now();
    searching = Promise.all([searchCast(waitMs), searchDlna(waitMs)]).then(() => {}).finally(() => { searching = null; });
  }
  if (searching) await searching; // wait for this look's answers, so a TV just switched on shows up
  const now = Date.now();
  for (const [id, d] of devices) if (now - d.seen > FORGET_MS) devices.delete(id);
  return [...devices.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const getDevice = (id: string) => devices.get(id);

/**
 * This computer's network addresses. A PC often has extra virtual adapters (WSL, Hyper-V, VPN), and
 * Windows may send a search out on one of those where no TV can hear it, so search on each.
 */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces()).flat()
    .filter((a): a is os.NetworkInterfaceInfo => Boolean(a && a.family === 'IPv4' && !a.internal))
    .map((a) => a.address);
}

const searchCast = (waitMs: number) => Promise.all(lanAddresses().map((ip) => searchCastOn(ip, waitMs))).then(() => {});
const searchDlna = (waitMs: number) => Promise.all(lanAddresses().map((ip) => searchDlnaOn(ip, waitMs))).then(() => {});

function searchCastOn(ip: string, waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    let m: ReturnType<typeof mdns>;
    try { m = mdns({ interface: ip }); } catch { return resolve(); }
    const txt = new Map<string, Record<string, string>>();
    const srv = new Map<string, { port: number; target: string }>();
    const addr = new Map<string, string>();
    const settle = () => {
      for (const [instance, s] of srv) {
        const host = addr.get(s.target);
        if (!host) continue;
        const t = txt.get(instance) ?? {};
        const id = `cc:${t.id ?? instance}`;
        devices.set(id, { id, kind: 'chromecast', name: t.fn || instance.split('._googlecast')[0], model: t.md, host, port: s.port, seen: Date.now() });
      }
    };
    m.on('response', (res) => {
      for (const r of [...res.answers, ...res.additionals]) {
        if (r.type === 'SRV') srv.set(r.name, { port: r.data.port, target: r.data.target });
        else if (r.type === 'A') addr.set(r.name, r.data);
        else if (r.type === 'TXT') {
          const fields: Record<string, string> = {};
          for (const b of ([] as unknown[]).concat(r.data)) {
            const [k, ...v] = String(b).split('=');
            if (k) fields[k] = v.join('=');
          }
          txt.set(r.name, fields);
        }
      }
      settle();
    });
    m.on('error', () => {});
    m.query({ questions: [{ name: '_googlecast._tcp.local', type: 'PTR' }] });
    setTimeout(() => m.query({ questions: [{ name: '_googlecast._tcp.local', type: 'PTR' }] }), 1000);
    setTimeout(() => { try { m.destroy(); } catch { /* closed */ } resolve(); }, waitMs);
  });
}

function searchDlnaOn(ip: string, waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const found = new Set<string>();
    sock.on('error', () => { try { sock.close(); } catch { /* closed */ } resolve(); });
    sock.on('message', (msg) => {
      const location = /^location:\s*(.+)$/im.exec(msg.toString())?.[1]?.trim();
      if (location && !found.has(location)) { found.add(location); void describe(location); }
    });
    sock.bind(0, ip, () => {
      try { sock.setMulticastInterface(ip); } catch { /* keep the default */ }
      const ask = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n');
      sock.send(ask, 1900, '239.255.255.250');
      setTimeout(() => { try { sock.send(ask, 1900, '239.255.255.250'); } catch { /* closed */ } }, 1000);
    });
    setTimeout(() => { try { sock.close(); } catch { /* closed */ } resolve(); }, waitMs);
  });
}

/** Read a renderer's description: its name and where its AVTransport control lives. */
async function describe(location: string) {
  try {
    const xml = await (await fetch(location, { signal: AbortSignal.timeout(4000) })).text();
    const tag = (name: string, s = xml) => new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`, 'i').exec(s)?.[1]?.trim();
    const services = xml.split(/<service>/i).slice(1);
    const av = services.find((s) => /AVTransport/i.test(tag('serviceType', s) ?? ''));
    const control = av && tag('controlURL', av);
    if (!control) return;
    const base = tag('URLBase') || location;
    const url = new URL(location);
    const id = `dlna:${tag('UDN') ?? location}`;
    devices.set(id, {
      id, kind: 'dlna', name: decodeXml(tag('friendlyName') ?? url.hostname), model: tag('modelName'),
      host: url.hostname, port: Number(url.port) || 80, controlUrl: new URL(control, base).href, seen: Date.now(),
    });
  } catch { /* not answering: skip it */ }
}

export const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
