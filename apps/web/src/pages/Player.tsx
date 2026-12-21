import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Hls, { type Level } from 'hls.js';
import {
  ArrowLeft, Play, Pause, Volume2, VolumeX, Maximize, Minimize, RotateCcw, RotateCw, Settings2,
  PictureInPicture2, SkipForward, Loader2, Users, Gauge, AlertTriangle, Share2,
} from 'lucide-react';
import { ShareSheet } from '../components/ShareSheet';
import { renderNowWatching } from '../lib/storyCard';
import { publicLink } from '../lib/share';
import { usePlayback } from '../store/playback';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { useLoadedAddons } from '../hooks/useAddons';
import { fetchStreams, type SourcedStream } from '../lib/addons';
import { proxiedUrl, resolveTorrentUrl, torrentPath, torrentUrl } from '../lib/server';
import { formatSpeed, formatTime, qualityOf, rankStreams } from '../lib/streams';
import { QualityBadge } from '../components/StreamList';

type Source =
  | { kind: 'native'; url: string }
  | { kind: 'hls'; url: string; fallback?: string }
  | { kind: 'remux'; base: string; duration: number }
  | { kind: 'youtube'; id: string };

interface TorrentStats { peers: number; downloadSpeed: number; progress: number; fileName?: string; webReady?: boolean; canRemux?: boolean; error?: string }

const isHlsUrl = (u: string) => /\.m3u8?(\?|$)/i.test(u) || /\/hls\//i.test(u);

/** Low-latency hls.js tuning: start fast, keep a small forward buffer, adapt quickly. */
const HLS_CONFIG: Partial<Hls['config']> = {
  lowLatencyMode: true,
  enableWorker: true,
  startLevel: -1,
  backBufferLength: 30,
  maxBufferLength: 20,
  maxMaxBufferLength: 60,
  liveSyncDurationCount: 3,
  abrEwmaDefaultEstimate: 3_000_000,
  manifestLoadingMaxRetry: 3,
  fragLoadingMaxRetry: 4,
};

export default function Player() {
  const session = usePlayback((s) => s.session);
  const startPlayback = usePlayback((s) => s.start);
  const nav = useNavigate();
  const profile = useActiveProfile();
  const saveProgress = useProfiles((s) => s.saveProgress);
  const addWatchTime = useProfiles((s) => s.addWatchTime);
  const [sharing, setSharing] = useState(false);
  const { addons } = useLoadedAddons();

  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [source, setSource] = useState<Source | null>(null);
  const [status, setStatus] = useState<string>('Preparing stream…');
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('moto.volume') ?? 1));
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  const [menu, setMenu] = useState(false);
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);
  const [stats, setStats] = useState<TorrentStats | null>(null);
  const [offset, setOffset] = useState(0); // remux mode: seconds skipped server-side

  const stream = session?.stream;
  const isLive = session?.meta.type === 'tv' || qualityOf(stream ?? ({} as SourcedStream)) === 'Live';
  const progressId = session?.meta.id;

  // ---------- resolve the stream into something playable ----------
  useEffect(() => {
    if (!stream) return;
    let alive = true;
    setError(null); setSource(null); setStats(null); setOffset(0); setWaiting(true);

    (async () => {
      try {
        if (stream.ytId) return setSource({ kind: 'youtube', id: stream.ytId });

        let infoHash = stream.infoHash;
        if (!infoHash && stream.torrentUrl) {
          setStatus('Loading torrent…');
          infoHash = (await resolveTorrentUrl(stream.torrentUrl)).infoHash;
        }
        if (infoHash) {
          setStatus('Connecting to peers…');
          const s = { ...stream, infoHash };
          const r = await fetch(torrentPath(infoHash, stream.fileIdx, '/stats'));
          const st: TorrentStats = await r.json();
          if (!alive) return;
          if (st.error) throw new Error(st.error);
          setStats(st);
          if (!st.webReady && st.canRemux) {
            const base = torrentPath(infoHash, stream.fileIdx);
            const probe = await fetch(`${base}/probe`).then((x) => x.json()).catch(() => ({ duration: 0 }));
            if (!alive) return;
            setSource({ kind: 'remux', base, duration: probe.duration ?? 0 });
          } else {
            setSource({ kind: 'native', url: torrentUrl(s) });
          }
          return;
        }

        if (stream.url) {
          const headers = stream.behaviorHints?.proxyHeaders?.request;
          const mixed = location.protocol === 'https:' && stream.url.startsWith('http:');
          const mustProxy = Boolean(headers && Object.keys(headers).length) || mixed;
          const proxied = proxiedUrl(stream.url, headers);
          if (isHlsUrl(stream.url) || isLive) setSource({ kind: 'hls', url: mustProxy ? proxied : stream.url, fallback: mustProxy ? undefined : proxied });
          else setSource({ kind: 'native', url: mustProxy ? proxied : stream.url });
          return;
        }
        throw new Error('This stream type is not supported');
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    })();
    return () => { alive = false; };
  }, [stream, isLive]);

  // ---------- attach source to <video> ----------
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !source || source.kind === 'youtube') return;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    setLevels([]);

    const resumeAt = isLive ? 0 : session?.startAt ?? 0;

    if (source.kind === 'hls') {
      const attach = (url: string, isFallback: boolean) => {
        if (Hls.isSupported()) {
          const hls = new Hls(HLS_CONFIG);
          hlsRef.current = hls;
          hls.loadSource(url);
          hls.attachMedia(v);
          hls.on(Hls.Events.MANIFEST_PARSED, (_e, d) => { setLevels(d.levels); if (resumeAt) v.currentTime = resumeAt; void v.play().catch(() => {}); });
          hls.on(Hls.Events.LEVEL_SWITCHED, (_e, d) => setLevel(hls.autoLevelEnabled ? -1 : d.level));
          hls.on(Hls.Events.ERROR, (_e, d) => {
            if (!d.fatal) return;
            if (d.type === Hls.ErrorTypes.NETWORK_ERROR && !isFallback && source.fallback) { hls.destroy(); attach(source.fallback, true); return; }
            if (d.type === Hls.ErrorTypes.MEDIA_ERROR) { hls.recoverMediaError(); return; }
            setError('This channel is offline or blocked in your region. Try another stream.');
          });
        } else {
          v.src = url; // Safari / iOS: native HLS
          void v.play().catch(() => {});
        }
      };
      attach(source.url, false);
    } else if (source.kind === 'remux') {
      const start = Math.floor(resumeAt);
      setOffset(start);
      v.src = `${source.base}/remux?t=${start}`;
      void v.play().catch(() => {});
    } else {
      v.src = source.url;
      const onMeta = () => { if (resumeAt && resumeAt < v.duration - 10) v.currentTime = resumeAt; };
      v.addEventListener('loadedmetadata', onMeta, { once: true });
      void v.play().catch(() => {});
    }
    return () => { hlsRef.current?.destroy(); hlsRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  // ---------- torrent stats polling ----------
  useEffect(() => {
    const hash = stream?.infoHash;
    if (!hash || !source) return;
    const t = setInterval(async () => {
      try { setStats(await fetch(torrentPath(hash, stream.fileIdx, '/stats')).then((r) => r.json())); } catch { /* ignore */ }
    }, 2000);
    return () => clearInterval(t);
  }, [stream, source]);

  // ---------- video element events ----------
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const remux = source?.kind === 'remux';
    const on: Record<string, () => void> = {
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      waiting: () => setWaiting(true),
      playing: () => { setWaiting(false); setError(null); },
      canplay: () => setWaiting(false),
      timeupdate: () => setTime(v.currentTime + (remux ? offset : 0)),
      durationchange: () => setDuration(remux ? (source as { duration: number }).duration : v.duration),
      progress: () => { if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1) + (remux ? offset : 0)); },
      volumechange: () => { setMuted(v.muted); setVolume(v.volume); localStorage.setItem('moto.volume', String(v.volume)); },
      error: () => {
        if (source?.kind === 'native' && stats?.canRemux && stream?.infoHash) {
          setSource({ kind: 'remux', base: torrentPath(stream.infoHash, stream.fileIdx), duration: 0 });
        } else if (source?.kind === 'native') {
          setError('Your browser can’t play this file format. Try another stream, or use the Moto desktop app.');
        }
      },
      ended: () => void playNext(),
    };
    for (const [k, fn] of Object.entries(on)) v.addEventListener(k, fn);
    v.volume = volume;
    if (remux) setDuration((source as { duration: number }).duration);
    return () => { for (const [k, fn] of Object.entries(on)) v.removeEventListener(k, fn); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, offset, stats?.canRemux]);

  // ---------- save progress ----------
  const persist = useCallback(() => {
    const v = videoRef.current;
    if (!session || !progressId || isLive || !v || !duration || time < 5) return;
    const { meta, video, addonId } = session;
    saveProgress({
      id: progressId, type: meta.type, name: meta.name, poster: meta.poster, background: meta.background, releaseInfo: meta.releaseInfo, addonId,
      videoId: video?.id, episodeLabel: video ? `S${video.season} E${video.episode} · ${video.title}` : undefined,
      position: time, duration,
    });
  }, [session, progressId, isLive, duration, time, saveProgress]);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    const t = setInterval(() => persistRef.current(), 5000);
    return () => { clearInterval(t); persistRef.current(); };
  }, []);

  // ---------- watch time for Replay ----------
  // Counts real playback seconds (not seeking or buffering) and flushes them every 15 s.
  const watched = useRef(0);
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => {
      const now = v.currentTime;
      if (lastTick.current !== null && !v.paused) {
        const d = now - lastTick.current;
        if (d > 0 && d < 2) watched.current += d;
      }
      lastTick.current = now;
    };
    const reset = () => { lastTick.current = null; };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('seeking', reset);
    v.addEventListener('pause', reset);
    return () => { v.removeEventListener('timeupdate', onTime); v.removeEventListener('seeking', reset); v.removeEventListener('pause', reset); };
  }, [source]);
  const flushWatch = useCallback(() => {
    const secs = Math.round(watched.current);
    if (!session || secs < 1) return;
    watched.current -= secs;
    const { meta, video } = session;
    addWatchTime({
      id: meta.id, type: meta.type, name: meta.name, poster: meta.poster, background: meta.background, genres: meta.genres,
      cast: meta.castFull?.slice(0, 6).map(({ id, name, photo }) => ({ id, name, photo })) ?? meta.cast?.slice(0, 6).map((name) => ({ name })),
      videoId: video?.id,
    }, secs);
  }, [session, addWatchTime]);
  const flushRef = useRef(flushWatch);
  flushRef.current = flushWatch;
  useEffect(() => {
    const t = setInterval(() => flushRef.current(), 15000);
    const onHide = () => flushRef.current();
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onHide); flushRef.current(); };
  }, []);
  // Flush when switching to another episode/stream, so time is credited to the right title.
  useEffect(() => () => flushRef.current(), [session]);

  // ---------- next episode ----------
  const nextVideo = useMemo(() => {
    const vids = session?.meta.videos ?? [];
    const i = vids.findIndex((x) => x.id === session?.video?.id);
    const n = i >= 0 ? vids[i + 1] : undefined;
    return n && (!n.released || new Date(n.released).getTime() < Date.now()) ? n : undefined;
  }, [session]);

  const playNext = useCallback(async () => {
    if (!session || !nextVideo || !profile?.prefs.autoplayNext) return;
    setStatus(`Loading S${nextVideo.season}E${nextVideo.episode}…`);
    setWaiting(true);
    const found = rankStreams(await fetchStreams(addons, session.meta.type, nextVideo.id), profile.prefs.quality);
    const sameAddon = found.find((s) => s.addonId === session.stream.addonId) ?? found[0];
    if (sameAddon) startPlayback({ ...session, video: nextVideo, stream: sameAddon, alternatives: found, startAt: 0 });
  }, [session, nextVideo, profile, addons, startPlayback]);

  // ---------- controls ----------
  const toggle = () => { const v = videoRef.current; if (!v) return; v.paused ? void v.play() : v.pause(); };
  const seekTo = (t: number) => {
    const v = videoRef.current;
    if (!v || isLive) return;
    t = Math.max(0, Math.min(duration || t, t));
    if (source?.kind === 'remux') {
      // Seeking inside the already-remuxed window is instant; otherwise restart ffmpeg at the new offset.
      if (t >= offset && t <= buffered) { v.currentTime = t - offset; return; }
      setOffset(Math.floor(t));
      setTime(t);
      v.src = `${source.base}/remux?t=${Math.floor(t)}`;
      void v.play().catch(() => {});
      return;
    }
    v.currentTime = t;
  };
  const skip = (d: number) => seekTo(time + d);
  const toggleFs = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await wrapRef.current?.requestFullscreen().catch(() => {});
      // Rotate phones to landscape in fullscreen where supported
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {});
    }
  };
  const pip = () => { const v = videoRef.current; if (!v) return; document.pictureInPictureElement ? void document.exitPictureInPicture() : void v.requestPictureInPicture?.().catch(() => {}); };
  const setHlsLevel = (l: number) => { if (hlsRef.current) { hlsRef.current.currentLevel = l; setLevel(l); } setMenu(false); };
  const switchStream = (s: SourcedStream) => { setMenu(false); if (session) startPlayback({ ...session, stream: s, startAt: isLive ? 0 : time }); };

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const v = videoRef.current;
      if (!v) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'k') { e.preventDefault(); toggle(); }
      else if (k === 'f') void toggleFs();
      else if (k === 'm') v.muted = !v.muted;
      else if (k === 'arrowright' || k === 'l') skip(10);
      else if (k === 'arrowleft' || k === 'j') skip(-10);
      else if (k === 'arrowup') { e.preventDefault(); v.volume = Math.min(1, v.volume + 0.1); }
      else if (k === 'arrowdown') { e.preventDefault(); v.volume = Math.max(0, v.volume - 0.1); }
      else if (k === 'escape' && !document.fullscreenElement) nav(-1);
      poke();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Auto-hide controls
  const hideTimer = useRef<number>();
  const poke = () => {
    setUiVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => { if (!videoRef.current?.paused) { setUiVisible(false); setMenu(false); } }, 3000);
  };
  useEffect(() => { poke(); return () => window.clearTimeout(hideTimer.current); }, []);

  if (!session || !stream) {
    return (
      <div className="grid h-screen place-items-center bg-black text-center">
        <div><p className="mb-4 text-ink-400">Nothing is playing.</p><button className="btn-primary" onClick={() => nav('/')}>Go home</button></div>
      </div>
    );
  }

  const title = session.video ? `${session.meta.name} · S${session.video.season}E${session.video.episode}` : session.meta.name;
  const pct = (n: number) => (duration ? `${(n / duration) * 100}%` : '0%');
  const alternatives = session.alternatives.filter((s) => s !== stream).slice(0, 30);

  return (
    <div ref={wrapRef} onMouseMove={poke} onTouchStart={poke}
      className={`fixed inset-0 z-50 select-none bg-black ${uiVisible ? '' : 'cursor-none'}`}>
      {source?.kind === 'youtube' ? (
        <iframe src={`https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="h-full w-full" />
      ) : (
        <video ref={videoRef} playsInline autoPlay preload="auto" className="h-full w-full" onClick={toggle} onDoubleClick={() => void toggleFs()} />
      )}

      {/* Buffering / connecting */}
      {(waiting || !source) && !error && source?.kind !== 'youtube' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-black/50 px-6 py-5 backdrop-blur">
            <Loader2 className="h-10 w-10 animate-spin text-moto-500" />
            <p className="text-sm font-medium">{source ? 'Buffering…' : status}</p>
            {stats && <p className="text-xs text-ink-300">{stats.peers} peers · {formatSpeed(stats.downloadSpeed)}</p>}
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-6">
          <div className="max-w-md text-center">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-moto-500" />
            <p className="mb-5 text-sm text-ink-300">{error}</p>
            <div className="flex flex-wrap justify-center gap-3">
              {alternatives[0] && <button className="btn-primary" onClick={() => switchStream(alternatives[0])}>Try next stream</button>}
              <button className="btn-ghost" onClick={() => nav(-1)}>Back</button>
            </div>
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className={`safe-top absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent p-4 transition-opacity sm:p-6 ${uiVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <div className="flex items-center gap-3">
          <button onClick={() => nav(-1)} className="btn-icon" aria-label="Back"><ArrowLeft /></button>
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-bold">{title}</p>
            <p className="truncate text-xs text-ink-300">{session.video?.title ?? stream.addonName}</p>
          </div>
          <button onClick={() => { videoRef.current?.pause(); setSharing(true); }} className="btn-icon ml-auto shrink-0" aria-label="Share what you're watching"><Share2 className="h-5 w-5" /></button>
          {stats && stream.infoHash && (
            <div className="hidden items-center gap-4 rounded-full bg-black/50 px-4 py-2 text-xs text-ink-300 backdrop-blur sm:flex">
              <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{stats.peers}</span>
              <span className="inline-flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5" />{formatSpeed(stats.downloadSpeed)}</span>
              <span>{Math.round((stats.progress ?? 0) * 100)}% cached</span>
            </div>
          )}
          {isLive && <span className="inline-flex items-center gap-1.5 rounded-full bg-moto-600 px-3 py-1 text-xs font-bold"><span className="h-2 w-2 animate-pulse rounded-full bg-white" />LIVE</span>}
        </div>
      </div>

      {/* Bottom controls */}
      {source?.kind !== 'youtube' && (
        <div className={`safe-bottom absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-4 pt-16 transition-opacity sm:px-6 ${uiVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
          {!isLive && (
            <div className="group relative mb-3 flex items-center gap-3 text-xs tabular-nums text-ink-300">
              <span className="w-14 text-right">{formatTime(time)}</span>
              <div className="relative h-1 flex-1 rounded-full bg-white/20 transition-all group-hover:h-1.5">
                <div className="absolute inset-y-0 left-0 rounded-full bg-white/30" style={{ width: pct(buffered) }} />
                <div className="absolute inset-y-0 left-0 rounded-full bg-moto-500" style={{ width: pct(time) }} />
                <input type="range" min={0} max={duration || 0} step={1} value={time} onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Seek" className="seek absolute -top-1.5 left-0 h-4 w-full cursor-pointer" />
              </div>
              <span className="w-14">{formatTime(duration)}</span>
            </div>
          )}
          <div className="flex items-center gap-1 sm:gap-2">
            {!isLive && <button onClick={() => skip(-10)} className="btn-icon bg-transparent" aria-label="Back 10 seconds"><RotateCcw className="h-5 w-5" /></button>}
            <button onClick={toggle} className="grid h-12 w-12 place-items-center rounded-full bg-white text-black transition hover:scale-105" aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause className="h-6 w-6 fill-black" /> : <Play className="h-6 w-6 translate-x-0.5 fill-black" />}
            </button>
            {!isLive && <button onClick={() => skip(10)} className="btn-icon bg-transparent" aria-label="Forward 10 seconds"><RotateCw className="h-5 w-5" /></button>}
            <div className="group/vol ml-1 hidden items-center sm:flex">
              <button onClick={() => { const v = videoRef.current; if (v) v.muted = !v.muted; }} className="btn-icon bg-transparent" aria-label="Mute">
                {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Volume"
                onChange={(e) => { const v = videoRef.current; if (v) { v.volume = Number(e.target.value); v.muted = false; } }}
                className="w-0 accent-moto-500 transition-all group-hover/vol:w-24" />
            </div>

            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              {nextVideo && <button onClick={() => void playNext()} className="btn-ghost hidden sm:inline-flex"><SkipForward className="h-4 w-4" />Next episode</button>}
              <div className="relative">
                <button onClick={() => setMenu((m) => !m)} className="btn-ghost px-3" aria-label="Quality and source">
                  <Settings2 className="h-4 w-4" /><QualityBadge q={levels.length && level >= 0 ? (levels[level].height >= 2000 ? '4K' : levels[level].height >= 1000 ? '1080p' : levels[level].height >= 700 ? '720p' : '480p') : qualityOf(stream)} />
                </button>
                {menu && (
                  <div className="absolute bottom-14 right-0 max-h-[60vh] w-[min(88vw,360px)] overflow-y-auto rounded-2xl border border-white/10 bg-ink-900/95 p-2 shadow-2xl backdrop-blur-xl">
                    {levels.length > 1 && (<>
                      <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Quality</p>
                      <button onClick={() => setHlsLevel(-1)} className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${level === -1 ? 'text-moto-400' : ''}`}>Auto (best for your connection)</button>
                      {levels.map((l, i) => ({ l, i })).sort((a, b) => b.l.height - a.l.height).map(({ l, i }) => (
                        <button key={i} onClick={() => setHlsLevel(i)} className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${level === i ? 'text-moto-400' : ''}`}>
                          {l.height ? `${l.height}p` : `Level ${i + 1}`} <span className="text-xs text-ink-400">{Math.round(l.bitrate / 1000)} kbps</span>
                        </button>
                      ))}
                    </>)}
                    {alternatives.length > 0 && (<>
                      <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-ink-400">Other sources</p>
                      {alternatives.map((s, i) => (
                        <button key={i} onClick={() => switchStream(s)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10">
                          <QualityBadge q={qualityOf(s)} />
                          <span className="min-w-0 flex-1 truncate">{(s.title ?? s.name ?? '').split('\n')[0]}</span>
                        </button>
                      ))}
                    </>)}
                  </div>
                )}
              </div>
              {'pictureInPictureEnabled' in document && <button onClick={pip} className="btn-icon hidden bg-transparent sm:inline-flex" aria-label="Picture in picture"><PictureInPicture2 className="h-5 w-5" /></button>}
              <button onClick={() => void toggleFs()} className="btn-icon bg-transparent" aria-label="Fullscreen">{fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</button>
            </div>
          </div>
        </div>
      )}
      {sharing && (
        <ShareSheet title="Share what you’re watching" filename="moto-now-watching.png"
          text={`${isLive ? 'Watching live:' : 'Watching'} ${title} on Moto 🔴`}
          url={publicLink(session.meta.id, session.meta.type)}
          render={() => renderNowWatching({
            title: session.meta.name, poster: session.meta.poster, background: session.meta.background ?? session.video?.thumbnail, live: isLive, profileName: profile?.name,
            subtitle: session.video ? `S${session.video.season} · E${session.video.episode} · ${session.video.title}` : session.meta.releaseInfo,
            progress: duration ? time / duration : undefined,
          })}
          onClose={() => setSharing(false)} />
      )}
    </div>
  );
}
