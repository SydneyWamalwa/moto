<div align="center">

# 🔴 Ember

**Stream everything. Movies, series and live TV from Africa and the world, in one place.**

An ember is the glow that keeps a fire going all night.

Web · Android · iOS · Windows · macOS · Linux · TV

**[▶ Open Ember](https://moto-orwq.onrender.com)** · **[⬇ Download the apps](https://sydneywamalwa.github.io/moto/)** · **[📺 Install on your TV](https://sydneywamalwa.github.io/moto/#tv)**

</div>

---

Ember is an open, addon-powered streaming app. It aggregates catalogs from every major platform (Netflix, Showmax, Prime Video, Disney+, Apple TV+, Max…), plays torrents and magnet links almost instantly through its own streaming engine, and brings free-to-air TV from every African country plus the UK, USA and the rest of the world.

## Features

| | |
|---|---|
| ⚡ **Fast start, little buffering** | The torrent engine fetches only the file you're watching. It reads the file's start and end first, and the pieces at the playhead before anything else. It also warms the best stream up while you're still reading the details page. Live TV uses a low-latency hls.js setup. |
| 🧲 **Magnets & torrents** | Plays from an info hash, a magnet link or a `.torrent` URL, with HTTP range streaming and seeking. MKV, AVI and HEVC files are remuxed to MP4 on the fly when ffmpeg is installed. |
| 🌍 **Every platform, by region** | Rows like "Series on Showmax" and "Movies on Netflix" for Kenya, Nigeria, South Africa, Ghana, Egypt, the US, the UK and more. There's also a **Made in Africa** catalog (Nollywood, South Africa, Kenya…). |
| 📺 **Live TV by country** | All 54 African countries, the UK, the USA and global channels. Filter by category (news, sports, kids…), search, save favourites, and start a channel with one tap. |
| 🧩 **Addons** | Three official addons ship built in. Community addons install by URL. Ember speaks the open Stremio addon protocol, so existing addons work as they are. An SDK is included for building new ones. |
| 🎭 **People** | Browse and search actors, actresses and directors. Each person has a page with photo, bio and full filmography (filter movies or shows, sort by popularity, year or rating), a one-tap **Play**, and a **Surprise me** button. Cast photos on every title link to the actor's page. |
| 📤 **Share to stories** | Share what you're watching to **WhatsApp Status, Instagram Stories, X** and more. Ember makes a story-sized image (1080×1920) with the poster, title, episode and your progress. On phones it opens the system share sheet with the image attached. On desktop you get WhatsApp and X links and can download the image. |
| ✨ **Replay** | A Spotify Wrapped-style recap **every month** plus a big one **at the end of the year**. It shows hours watched, your #1 title, top shows, top movies, top stars, top genres and your "vibe", your biggest binge day, prime time and live TV. You tap through it like a story and can share it as an image. Replay is worked out on your device from real playback time, not time spent paused or buffering. |
| 🧩 **More addons, your choice** | **Public Domain Movies** (500+ free films over BitTorrent) and **Anime Kitsu** (anime catalogs, adds an Anime tab to Discover) come installed but switched off: each person turns them on in Addons. **Import from Stremio** brings over the addons you already use, by pasting their links or signing in to your Stremio account once (the password isn't stored). |
| 📂 **Open file** | Play a magnet link, a `.torrent` file or a video already on your device from Menu → Open file. Local files play straight from disk and aren't shown to friends. |
| 🔐 **Accounts** | Sign up with a username and password. Your profiles, watchlists, favourites, progress, addons and preferences are saved to your account and follow you to every device. You can change your password (which signs out other devices), sign out, or delete your account. Accounts are stored in the server's database, so use Turso in the cloud to keep them (see `docs/HOSTING.md`). |
| 🤝 **Friends** | Follow people and see what they're **watching right now**: the exact title, episode and how far in. You also see what they've watched lately. **Rankings** show the most-watched titles among your friends and across everyone on Ember, by day, week, month or year. There are profile pages with followers and following, and a home row showing friends watching now. Privacy controls: everyone, followers only or private, and you can hide "watching now". |
| ⭐ **Ratings & awards** | Title pages show the release year, age rating, runtime, **IMDb** rating (with vote count), **Rotten Tomatoes** Tomatometer (fresh or rotten), Metacritic, the cast, a short **"In short"** summary with the full description one tap away, and an **awards** card (Oscars and Emmys won or nominated, total wins and nominations). |
| 💬 **Subtitles in many languages** | Subtitles come from addons (OpenSubtitles is installed by default), from `.srt` and `.vtt` files inside the torrent, from HLS streams, or from a file on your device. You can set a preferred language (Swahili, Amharic, Hausa, Yoruba, Zulu, French, Arabic, Portuguese and more), turn them on automatically, resize and restyle them, and re-sync them with `[` and `]`. |
| ⌨️ **Keyboard shortcuts** | Shortcuts work everywhere on desktop: `/` to search, `g` then a letter to jump between pages, `Enter`/`w`/`f`/`t` on title pages, and full player control (`Space`, `j`/`l`, `0`–`9`, `<`/`>` for speed, `c` for subtitles, `n` for the next episode, `i` for stream stats). Press `?` to see them all. |
| 👤 **Profiles** | Up to 8 profiles with avatars, colours and a **Kids mode**. Each profile keeps its own watchlist, favourites, history and preferences. |
| ▶️ **Continue watching** | One tap resumes exactly where you stopped, with a progress bar and time left. When you finish an episode, the card moves on to the next one and shows how many episodes are left. |
| 🔔 **New episode alerts** | Ember checks every show you're watching or have on your watchlist. When new episodes come out, you get a "2 new episodes" badge, an entry under the notification bell, *NEW* tags on the episodes, and a notification on your device if you allow it. Tapping it starts the right episode. |
| 🔖 **Watchlist & favourites** | Save titles to watch later, and keep your favourites in one place. |
| 📅 **Calendar** | A month view plus "Coming up" and "Recently released" lists for everything on your watchlist: new episodes and movie releases. |
| 🎚️ **Quality choice** | Pick from 4K, 1080p, 720p or 480p. Streams are grouped and filterable by quality, Ember picks the closest match to your preference, and HLS lets you switch quality in the player. There's also a data-saver mode. |
| 📱 **Responsive** | Sidebar on desktop, bottom tabs on phones. It installs as a PWA, and native shells exist for mobile and desktop. |

## Try it free in the cloud

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SydneyWamalwa/moto)

You need three free things: a **Trakt Client ID** (catalogs), a **Turso database** (so Friends accounts are never lost) and a **Render** account (hosting). The step-by-step guide is in [docs/HOSTING.md](docs/HOSTING.md).

Things to know about the free plan:
* The server sleeps after 15 minutes without visitors, so the first visit after that takes about a minute to wake it.
* Bandwidth is limited, and free hosts may restrict peer-to-peer traffic. For heavy torrent streaming, use the desktop app, which runs the streaming server on your own computer.

## Quick start

```bash
git clone https://github.com/SydneyWamalwa/moto.git
cd moto
cp .env.example .env          # add a free Trakt Client ID for the Discover catalogs
npm install
npm run build
npm start                      # → http://localhost:11470
```

For development with hot reload:

```bash
npm run dev                    # server on :11470, web UI on :5173
```

> **Catalog key**: set `TRAKT_CLIENT_ID` in `.env`. It's free and you get it instantly (see above). If you ever get a TMDB key, set `TMDB_API_KEY` too and Ember will use TMDB instead.
> Without either key Ember still works through Cinemeta (installed by default), but the platform and Africa rows are turned off.

> **OMDb key (optional)**: for IMDb, Rotten Tomatoes and Metacritic scores and awards, get a free key at <https://www.omdbapi.com/apikey.aspx> and set `OMDB_API_KEY`.
> **Friends**: Ember Social is built into the server and stores accounts in SQLite (`SOCIAL_DB`, Node 22.5+). For friends on different devices to find each other, everyone points at the same hosted server (Settings → Friends server). Set `SOCIAL=off` to disable it.

Optional: install **ffmpeg** so MKV, AVI and HEVC torrents play in the browser.

## Platforms

| Platform | How |
|---|---|
| **Web** | `npm start`, then open `http://<host>:11470`. Installable as a PWA. |
| **Desktop** (Win/macOS/Linux) | `npm run desktop`. To build installers: `npm run dist -w apps/desktop`. The desktop app runs the streaming server for you and shares it on your Wi-Fi. |
| **Android / iOS** | `npm run mobile:sync`, then `npm run android -w apps/mobile` or `npm run ios -w apps/mobile`. You need Android Studio or Xcode. |
| **TV** | Android TV, Google TV and Fire TV install the Android app (it shows on the TV home screen and works with the remote). Samsung, LG and other smart TVs open the website in the TV browser. Step-by-step: [Install on your TV](https://sydneywamalwa.github.io/moto/#tv). |
| **Self-hosted server** | `docker build -t moto . && docker run -p 11470:11470 -e TRAKT_CLIENT_ID=… moto` |

On phones, open **Settings → Streaming server** and enter the address of a computer running Ember (e.g. `http://192.168.1.20:11470`) or of your self-hosted server. Live TV and direct streams work without a server.

## Project layout

```
apps/
  server/     Node streaming server: torrent engine, live-TV proxy, official addons
  web/        React + Vite + Tailwind UI (also used by desktop and mobile)
  desktop/    Electron shell that runs the server in-process
  mobile/     Capacitor shell for Android and iOS
packages/
  addon-sdk/  @moto/addon-sdk: types, builder, HTTP server, quality detection
examples/
  hello-addon/  A complete community addon in about 40 lines
docs/
  ADDONS.md, ARCHITECTURE.md, community-addons.json
```

## Official addons

| Addon | What it does |
|---|---|
| **Ember Discover** | Catalogs from Trakt (or TMDB if you set a key): Trending, Popular, Top rated, Coming soon, **Made in Africa**, and **On streaming platforms** by provider and region. It also supplies full metadata: cast, trailers, seasons, episodes with air dates, and "available on". |
| **Ember Live** | Free-to-air channels from the community [iptv-org](https://github.com/iptv-org/iptv) index, browsable by country (Africa / UK / USA / Global) and category. |
| **Ember Open Cinema** | Legally free films: the Blender open movies over BitTorrent, and public-domain classics from the Internet Archive. |

See **[docs/ADDONS.md](docs/ADDONS.md)** to build and publish your own addon.

## Legal

Ember is a media player and addon host. Like a web browser or a BitTorrent client, it doesn't host or index any content itself. The official addons only use legal sources: Trakt or TMDB metadata, publicly available free-to-air streams, Creative Commons and public-domain films. Community addons are made by third parties. You're responsible for making sure the content you stream through them is legal where you live.

## License

MIT
