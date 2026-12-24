/** Keeps the last server errors in memory for the admin page (console.error still prints them). */
export interface LoggedError { at: number; message: string }
const MAX = 60;
export const recentErrors: LoggedError[] = [];

const original = console.error.bind(console);
console.error = (...args: unknown[]) => {
  const message = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ').slice(0, 500);
  recentErrors.unshift({ at: Date.now(), message });
  if (recentErrors.length > MAX) recentErrors.length = MAX;
  original(...args);
};
process.on('unhandledRejection', (e) => console.error('[unhandled]', e));

/**
 * Peer-to-peer libraries (WebTorrent and the peer, tracker and DHT code under it) sometimes throw
 * from inside their own timers, for example a peer that times out after its socket was already
 * gone. Left alone, one bad peer kills the whole server and every film stops at once. Those
 * errors are logged and the server keeps going; anything else still stops it as before.
 */
const PEER_LIBS = /node_modules[\\/](webtorrent|bittorrent-[\w-]+|@thaunknown|simple-peer|torrent-discovery|k-rpc[\w-]*|bittorrent-dht|utp-native|ut_\w+|bitfield|torrent-piece|chunk-store-iterator|fs-chunk-store|random-access-file|load-ip-set|webrtc-polyfill|node-datachannel)[\\/]/;
process.on('uncaughtException', (e) => {
  const stack = (e as Error)?.stack ?? '';
  if (PEER_LIBS.test(stack)) {
    console.error('[torrent] recovered from a peer library error:', (e as Error).message, stack.split('\n')[1]?.trim() ?? '');
    return;
  }
  console.error('[fatal]', e);
  process.exit(1);
});
