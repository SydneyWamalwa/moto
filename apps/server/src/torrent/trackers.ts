/** Well-known public trackers. More announce sources = faster peer discovery = faster start. */
export const PUBLIC_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'udp://explodie.org:6969/announce',
  'udp://tracker.dler.org:6969/announce',
  'udp://open.tracker.cl:1337/announce',
  'udp://tracker-udp.gbitt.info:80/announce',
  'udp://tracker.theoks.net:6969/announce',
  'wss://tracker.webtorrent.dev',
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
];

/**
 * The community-maintained list of the trackers that are up right now
 * (https://github.com/ngosang/trackerslist), refreshed daily and merged with the list above.
 */
const LIVE_LIST = 'https://raw.githubusercontent.com/ngosang/trackerslist/master/trackers_best.txt';
let current = PUBLIC_TRACKERS;

async function refresh() {
  try {
    const res = await fetch(LIVE_LIST, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return;
    const fresh = (await res.text()).split('\n').map((l) => l.trim()).filter((l) => /^(udp|https?|wss?):\/\//.test(l));
    if (fresh.length) current = [...new Set([...fresh, ...PUBLIC_TRACKERS])];
  } catch { /* keep the last good list */ }
}
void refresh();
setInterval(() => void refresh(), 24 * 60 * 60_000).unref();

/** Trackers to announce new torrents to. */
export const trackers = () => current;
