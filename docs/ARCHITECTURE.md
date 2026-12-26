# Architecture & latency

```
┌──────────────┐  JSON (addon protocol)   ┌──────────────────────┐
│  Web UI      │ ───────────────────────▶ │ Community addons     │
│ (React/Vite) │                          └──────────────────────┘
│  web · PWA   │  /addons/*  /api/*       ┌──────────────────────┐   BitTorrent / DHT / WebRTC
│  Electron    │ ───────────────────────▶ │ Ember server (Node)   │ ◀──────────────────────────▶ peers
│  Capacitor   │ ◀─── video bytes ─────── │  torrent engine      │
└──────────────┘   (HTTP range / fMP4)    │  live HLS proxy      │ ◀── free-to-air HLS
                                          │  official addons     │ ◀── TMDB, iptv-org, archive.org
                                          └──────────────────────┘
```

## How Ember keeps start-up time and buffering low

**Torrents** (`apps/server/src/torrent`)

* **Finding peers quickly**: DHT, uTP, local peer discovery, about 11 public UDP and WebSocket trackers plus any the addon supplies, and up to 150 connections.
* **Pre-warming**: when the details page loads its streams, the UI calls `POST /api/torrent/:hash/:idx/prefetch` for the best torrent. By the time you press Play, peers are connected and the first megabytes are cached.
* **Download only what's needed**: every file in the torrent is deselected, then only the chosen file is selected.
* **Critical pieces**: the first ~4 MB (container header) and last ~1 MB (MP4 `moov` atom / MKV cues) are fetched first. Without them a player can't start or seek.
* **Pieces at the playhead first**: range requests use `createReadStream({ start, end })`, which prioritises the pieces right after the playhead, so seeking is fast.
* **No compression on media routes**: gzip would add latency and break range requests.
* **Remuxing instead of transcoding**: MKV and AVI files with H.264 video are copied into fragmented MP4 (`-c:v copy`), which uses almost no CPU. A seek outside the buffered window restarts ffmpeg at the new offset.
* **Cache management**: idle torrents are dropped after 10 minutes, and the disk cache is capped by `CACHE_MAX_GB` (oldest removed first).

**Live TV** (`apps/server/src/live`, `apps/web/src/pages/Player.tsx`)

* hls.js with `lowLatencyMode`, a 20-second forward buffer, `liveSyncDurationCount: 3` and a high starting bandwidth estimate, so it picks a good quality right away.
* Streams play **directly** first. Only if that fails on the network, the stream needs headers, or it's `http://` on an `https://` page does Ember switch to the proxy. The proxy passes segments through as they arrive instead of storing them first.

**The UI**

* Route-level code splitting, so the heavy player only loads when it's needed.
* Addon responses are cached in memory for 10 minutes, and duplicate requests are merged.
* Stream results show up as each addon replies, instead of waiting for the slowest one.
* Stream ranking: preferred quality first (stepping down before stepping up, to save bandwidth), then direct before P2P, then more seeders.

## Data

Profiles, watchlists, favourites, history and settings are stored on the device (localStorage via zustand). Nothing leaves your device except requests to the addons you installed, and, only if a profile signs in to Ember Social, what that profile watches.

## Ember Social (`apps/server/src/social`)

* SQLite through Node's built-in `node:sqlite` (Node 22.5+); the file is set by `SOCIAL_DB`. If SQLite isn't available, the module switches itself off and the API returns 501.
* Accounts use scrypt-hashed passwords. Sessions are random tokens, and only their SHA-256 hash is stored. Login and signup are rate-limited.
* `now_playing` is a heartbeat: the player posts every 30 s while playing and clears it when you leave. An entry counts as "live" for 90 s, so a closed tab drops off quickly.
* `activity` holds per-user, per-title, per-day seconds (flushed every 15 s with the Replay watch log, and capped per request).
* Rankings: **friends** = you plus the people you follow; **global** = everyone whose visibility is "everyone". They're ranked by distinct viewers, then minutes watched.
* Privacy (`everyone` / `followers` / `private` and "share watching now") is enforced on the server for every read.

## Ratings & awards (`apps/server/src/ratings`)

`GET /api/ratings/:imdbId` calls OMDb (`OMDB_API_KEY`) and caches the result for 24 h. It returns IMDb, Rotten Tomatoes and Metacritic scores, a short plot, and parsed awards (Oscars and Emmys won or nominated, total wins and nominations).

## Subtitles (`apps/server/src/subtitles`, `apps/web/src/lib/subtitles.ts`)

* Sources: the addon `subtitles` resource (e.g. OpenSubtitles), `.srt`/`.vtt` files inside the torrent, HLS subtitle tracks, and local files.
* The server converts SRT to WebVTT and fixes encodings (UTF-8, falling back to Windows-1252), which also avoids CORS problems.
* The player draws subtitles in its own overlay (not `<track>`). That keeps them in sync with remuxed streams that start at an offset, and allows sizing, styles and a ±0.1 s delay adjustment. Cue markup is sanitised, keeping only `<i>`, `<b>` and `<u>`.
