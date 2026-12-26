# Building Ember addons

Ember addons are small HTTP services that answer JSON requests. The protocol is the open **Stremio addon protocol**, plus a few optional Ember extensions. That means:

* any existing Stremio-protocol addon can be installed in Ember by URL, and
* addons you build for Ember also work in other clients that speak the protocol.

## Endpoints

| Path | Returns |
|---|---|
| `/manifest.json` | `Manifest`: id, name, types, catalogs, resources |
| `/catalog/{type}/{id}[/{extra}].json` | `{ metas: MetaPreview[] }` |
| `/meta/{type}/{id}.json` | `{ meta: Meta }` |
| `/stream/{type}/{id}.json` | `{ streams: Stream[] }` |
| `/subtitles/{type}/{id}.json` | `{ subtitles: Subtitle[] }` |

`extra` is URL-encoded `key=value&key=value`. The common keys are `search`, `genre` and `skip`, and Ember also uses `country`, `provider` and `region`. Series video ids are `{metaId}:{season}:{episode}`.

## A stream can be…

```jsonc
{ "url": "https://…/video.mp4" }                    // direct file
{ "url": "https://…/index.m3u8" }                   // HLS (live or VOD), adaptive quality
{ "infoHash": "08ada5…", "fileIdx": 0,              // BitTorrent
  "sources": ["tracker:udp://tracker.opentrackr.org:1337/announce"] }
{ "torrentUrl": "https://…/file.torrent" }          // Ember extension
{ "ytId": "dQw4w9WgXcQ" }                            // YouTube
{ "externalUrl": "https://www.netflix.com/title/…" } // opens the official app or site
```

Set `quality` (`4K`, `1080p`, `720p`, `480p`, `SD`, `Live`) to control how Ember groups streams. If it's missing, Ember reads the quality from `name` and `title`. Put `👤 123` (seeders) and `💾 1.4 GB` in the `title` and Ember will show them.

Live streams that need special headers can declare them:

```json
{ "url": "http://…/live.m3u8", "behaviorHints": { "notWebReady": true, "proxyHeaders": { "request": { "Referer": "https://example.tv" } } } }
```

Ember then plays the stream through its own proxy, which adds the headers, fixes CORS and rewrites the playlist.

## Ember extensions (all optional)

| Field | Where | Purpose |
|---|---|---|
| `official` | manifest | First-party badge (Ember addons only) |
| `group` | catalog | Groups catalogs in the UI |
| `country` | meta preview | Country flag on channel cards |
| `providers` | meta | "Also available on" chips |
| `nextAirDate` | meta | Next-episode badge and calendar |
| `quality` | stream | Explicit quality tag |
| `torrentUrl` | stream | `.torrent` file URL |
| `castFull` | meta | Cast with ids and photos: `{ id: "tmdbperson:123", name, character, photo }` |
| type `person` | catalog / meta | People catalogs (browse + `search`) and person pages with `credits`, `birthday`, `placeOfBirth`, `knownFor` |

## Using the SDK

```ts
import { AddonBuilder, serveHTTP } from '@moto/addon-sdk';

const addon = new AddonBuilder({
  id: 'community.myaddon', version: '1.0.0', name: 'My addon', description: '…',
  types: ['movie'], resources: ['catalog', 'stream'], idPrefixes: ['my:'],
  catalogs: [{ type: 'movie', id: 'picks', name: 'My picks', extra: [{ name: 'genre', options: ['Drama'] }] }],
})
  .catalog(async ({ extra }) => ({ metas: [/* … */] }))
  .stream(async ({ id }) => ({ streams: [/* … */] }))
  .build();

serveHTTP(addon, { port: 7000 });
```

There's a complete, runnable example in [`examples/hello-addon`](../examples/hello-addon/index.mjs).

## Publishing to the community directory

1. Host your addon somewhere public (Render, Fly.io, Vercel, Cloudflare Workers, a VPS…).
2. Open a pull request that adds it to [`community-addons.json`](community-addons.json).
3. Addons must not distribute content their authors don't have the right to distribute.
