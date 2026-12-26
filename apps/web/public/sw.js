// Ember service worker: caches the app shell for instant start-up, and plays movies and episodes
// from the pieces "load ahead" fetched into temporary storage (src/lib/loadAhead.ts); the app deletes
// them when the player closes. Other API calls are never cached.
const CACHE = 'moto-shell-v1';
const MEDIA = 'moto-media-v1';
const CHUNK = 2 * 1024 * 1024; // must match loadAhead.ts
const MAX_REPLY = 8 * CHUNK;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './icon.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/** Answer a video range request from loaded pieces; what isn't loaded yet streams from the server. */
async function fromSaved(req, path) {
  const cache = await caches.open(MEDIA);
  const metaRes = await cache.match(`/__media${path}/meta`);
  if (!metaRes) return fetch(req); // this title isn't being loaded ahead
  const { total, type } = await metaRes.json();
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || 'bytes=0-');
  const start = Number(m[1]);
  // The start of a new load comes from the server while it answers; from here when it doesn't
  // (a dropped connection, a restarting server), so a loaded film keeps playing
  if (start === 0 && !m[2]) {
    try { return await fetch(req); } catch { /* unreachable: answer from what's loaded */ }
  }
  if (start >= total) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  const openEnded = !m[2];
  // only "from here on" replies are capped: a request with a fixed end gets exactly that range
  let end = Math.min(openEnded ? total - 1 : Number(m[2]), total - 1, openEnded ? start + MAX_REPLY - 1 : Infinity);
  const first = Math.floor(start / CHUNK);
  const parts = [];
  for (let i = first; i <= Math.floor(end / CHUNK); i++) {
    const hit = await cache.match(`/__media${path}/${i}`);
    if (!hit) {
      // Reply with what's loaded when the player asked for "from here on" (it asks again for the rest).
      // A request with a fixed end must get all of it, or the player stops with a read error.
      if (parts.length && openEnded) { end = i * CHUNK - 1; break; }
      // Not loaded yet: let the server stream it as it arrives, rather than waiting for a whole piece
      return fetch(req);
    }
    parts.push(await hit.arrayBuffer());
  }
  const body = new Blob(parts).slice(start - first * CHUNK, end - first * CHUNK + 1);
  return new Response(body, {
    status: 206,
    headers: { 'Content-Type': type || 'video/mp4', 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' },
  });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // A movie or episode file inside a torrent (not stats/probe/remux), and not load-ahead's own requests
  if (e.request.method === 'GET' && url.origin === location.origin && /^\/api\/torrent\/[a-f0-9]{40}\/-?\d+$/i.test(url.pathname) && !e.request.headers.get('x-moto-prefetch')) {
    e.respondWith(fromSaved(e.request, url.pathname).catch(() => fetch(e.request)));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|addons)\//.test(url.pathname)) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok && /\.(js|css|svg|woff2?)$/.test(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});

// "New episode" notifications: tapping one opens (or focuses) Ember on that episode.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const win = list.find((c) => c.url.startsWith(self.registration.scope));
    if (win) return win.focus().then((w) => w && w.navigate ? w.navigate(url) : undefined);
    return self.clients.openWindow(url);
  }));
});
