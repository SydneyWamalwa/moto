import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Hls, { type Level } from 'hls.js';
import {
  ArrowLeft, Play, Pause, Zap, Volume1, Volume2, VolumeX, Maximize, Minimize, RotateCcw, RotateCw, Settings2,
  PictureInPicture2, SkipForward, ListVideo, Loader2, Download, Users, Gauge, AlertTriangle, Share2, Subtitles, Upload, Minus, Plus, Keyboard,
} from 'lucide-react';
import { ShareSheet } from '../components/ShareSheet';
import { CastControl } from '../components/CastControl';
import { renderNowWatching } from '../lib/storyCard';
import { publicLink } from '../lib/share';
import { usePlayback } from '../store/playback';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { useLoadedAddons } from '../hooks/useAddons';
import { fetchStreams, type SourcedStream } from '../lib/addons';
import { useSettings } from '../store/settings';
import { checkLocalStreamer, proxiedUrl, resolveTorrentUrl, streamingLocally, torrentPath, torrentUrl } from '../lib/server';
import { HEADROOM, riskyCodec, webReadyFile, browserCanPlay, isTorrent as isTorrentStream, canDecodeVideo, formatBytes, formatSpeed, formatTime, neededRate, qualityOf, rankStreams, runtimeSeconds, streamHints } from '../lib/streams';
import { bandwidth, constrained, reportBandwidth } from '../lib/network';
import { CHUNK, LoadAhead, loadAheadAvailable, type LoadAheadStatus } from '../lib/loadAhead';
import { QualityBadge } from '../components/StreamList';
import { MotoLoader } from '../components/Logo';
import { EpisodesDrawer } from '../components/EpisodesDrawer';
import type { Video } from '../lib/types';
import { useShortcutsHelp } from '../components/ShortcutsHelp';
import { report, type SocialItem } from '../lib/social';
import {
  activeCues, fetchAddonSubtitles, fetchTorrentSubtitles, languageName, loadCues, parseSubtitles, sortTracks, toIso1,
  type Cue, type SubTrack,
} from '../lib/subtitles';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const SUB_SIZE = { sm: 'text-base sm:text-xl', md: 'text-lg sm:text-2xl lg:text-3xl', lg: 'text-xl sm:text-3xl lg:text-4xl', xl: 'text-2xl sm:text-4xl lg:text-5xl' } as const;
const SUB_STYLE = {
  shadow: 'text-white [text-shadow:0_0_4px_#000,0_2px_3px_#000,0_0_1px_#000]',
  box: 'bg-black/75 text-white px-2 py-0.5 rounded box-decoration-clone',
  yellow: 'text-yellow-300 [text-shadow:0_0_4px_#000,0_2px_3px_#000,0_0_1px_#000]',
} as const;

type Source =
  | { kind: 'native'; url: string }
  | { kind: 'hls'; url: string; fallback?: string }
  | { kind: 'remux'; base: string; duration: number; transcode?: boolean; hevc?: boolean }
  | { kind: 'youtube'; id: string };

/** ffmpeg remux URL; `transcode` converts the picture for codecs the browser can't decode. */
const remuxSrc = (s: { base: string; transcode?: boolean; hevc?: boolean }, t: number) =>
  `${s.base}/remux?t=${Math.floor(t)}${s.transcode ? '&v=transcode' : s.hevc ? '&tag=hvc1' : ''}`;

interface AudioTrack { index: number; lang: string; title: string; codec: string; channels: number; default: boolean }
interface Probe { duration?: number; videoCodec?: string; pixFmt?: string; audio?: AudioTrack[] }

/** The audio track in the person's language (dubbed / dual-audio releases often default to another one). */
function preferredAudio(tracks: AudioTrack[] | undefined, pref: string | undefined): number | undefined {
  if (!tracks || tracks.length < 2 || pref === 'original') return undefined;
  const want = pref || 'en';
  const def = tracks.find((t) => t.default) ?? tracks[0];
  if (toIso1(def.lang) === want) return undefined; // the file already plays it
  return tracks.find((t) => toIso1(t.lang) === want)?.index;
}

const audioLabel = (t: AudioTrack) => {
  const lang = t.lang && t.lang !== 'und' ? languageName(t.lang) : `Track ${t.index + 1}`;
  const ch = t.channels >= 6 ? ' · 5.1' : t.channels === 2 ? ' · Stereo' : '';
  const title = t.title && !new RegExp(t.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(lang) ? ` · ${t.title}` : '';
  return `${lang}${title}${ch}`;
};

interface TorrentStats { peers: number; downloadSpeed: number; progress: number; downloaded?: number; fileName?: string; webReady?: boolean; canRemux?: boolean; error?: string }

/** waits between reconnects after a lost connection: about two minutes in all */
const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15_000, 15_000, 20_000, 25_000, 30_000];

const isHlsUrl = (u: string) => /\.m3u8?(\?|$)/i.test(u) || /\/hls\//i.test(u);

/**
 * hls.js tuning for smooth live TV: start on a quick estimate, keep ~30 s buffered and stay a few
 * segments behind the live edge (most channels aren't low-latency HLS, so hugging the edge stalls).
 */
const HLS_CONFIG: Partial<Hls['config']> = {
  lowLatencyMode: false,
  enableWorker: true,
  startLevel: -1,
  startFragPrefetch: true,
  backBufferLength: 30,
  maxBufferLength: 30,
  maxMaxBufferLength: 90,
  liveSyncDurationCount: 4,
  liveMaxLatencyDurationCount: 12,
  abrEwmaDefaultEstimate: 1_500_000,
  abrBandWidthUpFactor: 0.6,
  manifestLoadingMaxRetry: 4,
  levelLoadingMaxRetry: 4,
  fragLoadingMaxRetry: 6,
  fragLoadingRetryDelay: 500,
};

export default function Player() {
  const session = usePlayback((s) => s.session);
  const startPlayback = usePlayback((s) => s.start);
  const nav = useNavigate();
  const loc = useLocation();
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
  const [menu, setMenu] = useState<false | 'main' | 'subs'>(false);
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);
  const [stats, setStats] = useState<TorrentStats | null>(null);
  const statsRef = useRef(stats);
  const readRetries = useRef(0);
  /** this source has shown frames (survives reloads, unlike video.played) */
  const hasPlayed = useRef(false);
  const lastGoodTime = useRef(0);
  statsRef.current = stats;
  // audio tracks of the file being played (from ffprobe) and the one chosen; switching languages goes through /remux?a=
  const [probe, setProbe] = useState<Probe | null>(null);
  const [audioIdx, setAudioIdx] = useState<number | undefined>(undefined);
  const audioPick = useRef<number | undefined>(undefined);
  const resumeOverride = useRef<number | null>(null);
  const remuxUrl = (src: { base: string; transcode?: boolean; hevc?: boolean }, t: number) =>
    remuxSrc(src, t) + (audioPick.current !== undefined ? `&a=${audioPick.current}` : '');
  const [hlsAudio, setHlsAudio] = useState<{ name: string; lang?: string }[]>([]);
  const [hlsAudioIdx, setHlsAudioIdx] = useState(-1);
  const [offset, setOffset] = useState(0); // remux mode: seconds skipped server-side
  const [speed, setSpeed] = useState(1);
  const [showStats, setShowStats] = useState(false);
  /** How long this stream took from choosing it to the first frame, shown in Stream stats. */
  const startClock = useRef<{ at: number; took: number | null }>({ at: performance.now(), took: null });
  const [toast, setToast] = useState<string | null>(null);
  /** The film is playing on a TV; this screen is only a remote. */
  const casting = useRef(false);
  const openHelp = useShortcutsHelp((s) => s.set);
  const helpOpen = useShortcutsHelp((s) => s.open);
  // subtitles
  const [subTracks, setSubTracks] = useState<SubTrack[]>([]);
  const [subId, setSubId] = useState<string>('off');
  const [cues, setCues] = useState<Cue[]>([]);
  const [subDelay, setSubDelay] = useState(0);
  const [subText, setSubText] = useState<string[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const lastSubId = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const setPrefs = useProfiles((s) => s.setPrefs);

  const stream = session?.stream;
  const isLive = session?.meta.type === 'tv' || qualityOf(stream ?? ({} as SourcedStream)) === 'Live';
  const progressId = session?.meta.id;
  // Loader fill: setup stages before the video starts, then how much is buffered ahead (6 s = full)
  const STAGES: Record<string, number> = { 'Preparing stream…': 0.08, 'Loading torrent…': 0.16, 'Connecting to peers…': 0.28, 'Checking video format…': 0.45 };
  const loadProgress = !source
    ? (STAGES[status] ?? 0.1) + (stats ? Math.min(0.1, stats.peers / 100) : 0)
    : Math.max(0.5 * Number(time < 1), Math.min(1, Math.max(0, buffered - time) / 6));

  // ---------- resolve the stream into something playable ----------
  useEffect(() => {
    if (!stream) return;
    let alive = true;
    setError(null); setSource(null); setStats(null); setOffset(0); setWaiting(true); readRetries.current = 0; hasPlayed.current = false; lastGoodTime.current = 0;
    startClock.current = { at: performance.now(), took: null };
    setProbe(null); setAudioIdx(undefined); audioPick.current = undefined;
    // stop what was playing (another episode or source) while the new one loads
    const old = videoRef.current;
    if (old?.getAttribute('src')) { old.pause(); old.removeAttribute('src'); old.load(); }

    (async () => {
      try {
        if (stream.ytId) return setSource({ kind: 'youtube', id: stream.ytId });

        let infoHash = stream.infoHash;
        // Ember app on this computer (set up in Settings): use it if it's running, else the cloud server
        if ((infoHash || stream.torrentUrl) && (useSettings.getState().streamUrl || window.moto?.streamUrl)) await checkLocalStreamer();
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
          // Files the browser can't open (MKV, AVI…) or whose picture it may not decode (HEVC, AV1, 10-bit):
          // ask ffprobe what's inside, then remux (copy) or convert the picture to H.264.
          if (st.canRemux && (!st.webReady || !browserCanPlay(stream))) {
            setStatus('Checking video format…');
            const base = torrentPath(infoHash, stream.fileIdx);
            const probe: Probe = await fetch(`${base}/probe`).then((x) => x.json()).catch(() => ({}));
            if (!alive) return;
            setProbe(probe);
            // several languages: start on the person's preferred one
            const pick = preferredAudio(probe.audio, profile?.prefs.audioLang);
            if (pick !== undefined) { audioPick.current = pick; setAudioIdx(pick); }
            const decodable = probe.videoCodec ? canDecodeVideo(probe.videoCodec, probe.pixFmt) : browserCanPlay(stream);
            if (st.webReady && decodable && pick === undefined) setSource({ kind: 'native', url: torrentUrl(s) });
            else setSource({ kind: 'remux', base, duration: probe.duration ?? 0, transcode: !decodable, hevc: probe.videoCodec === 'hevc' });
          } else {
            setSource({ kind: 'native', url: torrentUrl(s) });
            // learn its audio tracks in the background, for the Audio menu (switching converts on the fly)
            if (st.canRemux) {
              void fetch(`${torrentPath(infoHash, stream.fileIdx)}/probe`).then((x) => x.json()).then((pr: Probe) => { if (alive && !('error' in pr)) setProbe(pr); }).catch(() => {});
            }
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
    setHlsAudio([]);

    const resumeAt = isLive ? 0 : resumeOverride.current ?? session?.startAt ?? 0;
    resumeOverride.current = null;

    if (source.kind === 'hls') {
      const attach = (url: string, isFallback: boolean) => {
        if (Hls.isSupported()) {
          const bw = bandwidth();
          const hls = new Hls({ ...HLS_CONFIG, capLevelToPlayerSize: true, ...(bw ? { abrEwmaDefaultEstimate: Math.round(bw * 0.8) } : {}) });
          hlsRef.current = hls;
          hls.loadSource(url);
          hls.attachMedia(v);
          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, d) => { setHlsAudio(d.audioTracks.map((a) => ({ name: a.name, lang: a.lang }))); setHlsAudioIdx(hls.audioTrack); });
          hls.on(Hls.Events.MANIFEST_PARSED, (_e, d) => {
            setLevels(d.levels);
            // Data saver: at most 720p; a 2G/3G or Save-Data connection: at most 480p
            const maxH = constrained() ? 480 : profile?.prefs.reduceData ? 720 : 0;
            if (maxH) {
              const ok = d.levels.map((l, i) => [l.height, i] as const).filter(([h]) => h && h <= maxH).sort((a, b) => b[0] - a[0])[0];
              if (ok) hls.autoLevelCapping = ok[1];
            }
            if (resumeAt) v.currentTime = resumeAt;
            void v.play().catch(() => {});
          });
          hls.on(Hls.Events.FRAG_LOADED, () => { if (hls.bandwidthEstimate) reportBandwidth(hls.bandwidthEstimate); });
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
      v.crossOrigin = null; // live channels come from other sites, most without CORS
      attach(source.url, false);
    } else if (source.kind === 'remux') {
      const start = Math.floor(resumeAt);
      setOffset(start);
      v.src = remuxUrl(source, start);
      void v.play().catch(() => {});
    } else {
      // From this site's own server, ask for the file in CORS mode: Chrome only plays the parts the
      // service worker loaded ahead when the video is a CORS request (without it every such part
      // failed with a read error, so loading ahead never played and reconnecting failed)
      v.crossOrigin = new URL(source.url, location.href).origin === location.origin ? 'anonymous' : null;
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
    // One request at a time, never left hanging: piled-up requests used up the browser's few
    // connections to the server, and the video itself then waited behind them.
    let busy = false;
    const t = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const st = await fetch(torrentPath(hash, stream.fileIdx, '/stats'), { signal: AbortSignal.timeout(8000) }).then((r) => r.json());
        if (!st.error) setStats(st);
      } catch { /* ignore */ } finally { busy = false; }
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
      playing: () => {
        setWaiting(false); setError(null);
        readRetries.current = 0; // a fresh set of reconnects for the next hiccup
        hasPlayed.current = true;
        if (startClock.current.took === null) startClock.current.took = (performance.now() - startClock.current.at) / 1000;
      },
      canplay: () => setWaiting(false),
      timeupdate: () => { setTime(v.currentTime + (remux ? offset : 0)); if (v.currentTime > 0) lastGoodTime.current = v.currentTime; },
      durationchange: () => setDuration(remux ? (source as { duration: number }).duration : v.duration),
      progress: () => { if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1) + (remux ? offset : 0)); },
      volumechange: () => { setMuted(v.muted); setVolume(v.volume); localStorage.setItem('moto.volume', String(v.volume)); },
      error: () => {
        if (source?.kind !== 'native') return;
        const me = v.error;
        const at = v.currentTime || lastGoodTime.current;
        const src = v.currentSrc || v.src;
        // A file that already played is a good file: an error now is a lost connection (the server
        // restarting, the network dropping), never a reason to convert it, which restarted the film
        // at 0:00 with no way to seek. Reconnect to the same file and carry on at the same second;
        // keep trying for about two minutes, the time a restarting server needs.
        const badRead = hasPlayed.current || v.played.length > 0 || (me && (me.code === MediaError.MEDIA_ERR_NETWORK || /PIPELINE_ERROR_READ|data source/i.test(me.message ?? '')));
        if (badRead) {
          const n = readRetries.current++;
          if (n >= RECONNECT_DELAYS.length) {
            setError('Lost the connection to this source. Trying another…');
            return;
          }
          if (n === 0) { setToast('Connection lost, reconnecting…'); window.setTimeout(() => setToast(null), 5000); }
          window.setTimeout(() => {
            if ((v.currentSrc || v.src) !== src) return; // moved on meanwhile
            v.addEventListener('loadedmetadata', () => { if (at > 0) v.currentTime = at; void v.play().catch(() => {}); }, { once: true });
            v.src = src;
            v.load();
          }, RECONNECT_DELAYS[n]);
          return;
        }
        const giveUp = () => setError('Your browser can’t play this file format. Try another stream, or use the Ember desktop app.');
        // Never played: a format the browser can't open. Convert it, from this moment, with its real length
        const remux = (can?: boolean) => {
          if (!can || !stream?.infoHash) return giveUp();
          resumeOverride.current = at || resumeOverride.current;
          setSource({ kind: 'remux', base: torrentPath(stream.infoHash, stream.fileIdx), duration: probe?.duration || (Number.isFinite(v.duration) ? v.duration : 0) || duration || 0 });
        };
        // the stats may not have arrived yet: ask, rather than give up on a file ffmpeg could play
        if (stats) remux(stats.canRemux);
        else if (stream?.infoHash) void fetch(torrentPath(stream.infoHash, stream.fileIdx, '/stats'), { signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).then((st: TorrentStats) => remux(st.canRemux)).catch(giveUp);
        else giveUp();
      },
      ended: () => void playNext(),
    };
    for (const [k, fn] of Object.entries(on)) v.addEventListener(k, fn);
    v.volume = volume;
    if (remux) setDuration((source as { duration: number }).duration);
    return () => { for (const [k, fn] of Object.entries(on)) v.removeEventListener(k, fn); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, offset, stats?.canRemux]);

  // ---------- sound but no picture: the browser can't decode this video codec ----------
  useEffect(() => {
    const v = videoRef.current;
    const hash = stream?.infoHash;
    if (!v || !hash || !source || isLive || source.kind === 'youtube' || source.kind === 'hls') return;
    if (source.kind === 'remux' && source.transcode) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (v.videoWidth > 0 || v.readyState < 2) return;
      if (!statsRef.current) { timer = setTimeout(check, 2000); return; } // wait for the stats to know if it can convert
      if (statsRef.current.canRemux) {
        setToast('Converting this video so it plays in your browser…');
        window.setTimeout(() => setToast(null), 4000);
        setSource({ kind: 'remux', base: torrentPath(hash, stream.fileIdx), duration: source.kind === 'remux' ? source.duration : (Number.isFinite(v.duration) ? v.duration : 0), transcode: true });
      } else {
        setError('Your browser can’t show the picture of this video, only the sound. Try another stream, or use the Ember desktop app.');
      }
    };
    const onPlaying = () => { clearTimeout(timer); timer = setTimeout(check, 1500); };
    v.addEventListener('playing', onPlaying);
    return () => { clearTimeout(timer); v.removeEventListener('playing', onPlaying); };
  }, [source, stream, stats?.canRemux, isLive]);

  /**
   * Back: stop downloading right away (a detached <video> can keep buffering), then return to the
   * title's list of sources, on this episode, so another source can be picked.
   */
  const leave = () => {
    const v = videoRef.current;
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    hlsRef.current?.destroy();
    hlsRef.current = null;
    const fromTitle = (loc.state as { from?: string } | null)?.from === 'title';
    if (fromTitle && window.history.length > 1) { nav(-1); return; }
    const m = session?.meta;
    if (!m || m.type === 'tv' || m.type === 'channel') { nav(-1); return; }
    const ep = session?.video ? `?video=${encodeURIComponent(session.video.id)}` : '';
    nav(`/title/${m.type}/${encodeURIComponent(m.id)}${ep}`, { replace: true });
  };

  // Leaving by any route (the phone or TV remote's Back too): stop the download with the page
  useEffect(() => {
    const v = videoRef.current;
    return () => { if (v) { v.pause(); v.removeAttribute('src'); v.load(); } };
  }, []);

  // ---------- connection slower than the film: play a lighter version instead of stopping ----------
  /** How many seconds of film arrive per second (1 = just keeps up), measured over the last ~30 s. */
  const keepUp = useRef<number | null>(null);
  /** Seconds left of the "loading ahead" wait (0 when not waiting). */
  const holdRef = useRef(0);
  useEffect(() => {
    keepUp.current = null;
    const v = videoRef.current;
    if (!v || !source || isLive) return;
    const samples: { t: number; end: number }[] = [];
    const t = setInterval(() => {
      // the buffered range that holds the playhead: its end moves as fast as the film arrives
      let end = -1;
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) end = v.buffered.end(i);
      if (!v.played.length) return; // still starting (finding peers): the dead-source check handles that
      const now = performance.now() / 1000;
      if (end < 0 || (samples.length && end < samples[samples.length - 1].end - 1)) { samples.length = 0; return; } // seeked
      samples.push({ t: now, end });
      while (samples.length > 2 && now - samples[0].t > 30) samples.shift();
      const first = samples[0];
      // Only judge once enough time has passed, and not when the buffer is simply full (browser stops loading)
      if (now - first.t >= 20 && end - v.currentTime < 120) keepUp.current = (end - first.end) / (now - first.t);
    }, 2000);
    return () => clearInterval(t);
  }, [source, isLive]);

  /**
   * What to play instead of a struggling source. Never a heavier file. A busy swarm matters most
   * (a source with 1 peer crawls on any connection); when the connection itself is the limit
   * (ratio = film-seconds arriving per second), the best quality it can keep up with.
   * lighterOnly: only files clearly smaller than the current one.
   */
  const rankNext = useCallback((current: SourcedStream, ratio: number | null, lighterOnly = false, anyWeight = false) => {
    if (!session) return [];
    const runtime = duration > 0 ? duration : runtimeSeconds(session.meta.runtime, session.meta.type);
    const curRate = neededRate(current, runtime) ?? Infinity;
    // a source that failed or stalled is a swarm or file problem, not the weight: anything goes then
    const limit = lighterOnly ? curRate * 0.8 : anyWeight ? Infinity : curRate * 1.05;
    const budget = ratio !== null && Number.isFinite(curRate) ? curRate * ratio * HEADROOM : Infinity;
    const seeds = (s: SourcedStream) => (isTorrentStream(s) ? streamHints(s).seeders ?? 5 : 1000);
    const tier = (s: SourcedStream) => { const n = seeds(s); return n >= 50 ? 3 : n >= 15 ? 2 : n >= 5 ? 1 : 0; };
    const cands = session.alternatives
      .filter((s) => s !== current && !tried.current.has(s) && !s.ytId && !(s.externalUrl && !s.url) && browserCanPlay(s))
      .map((s) => ({ s, r: neededRate(s, runtime) ?? curRate }))
      .filter((x) => x.r <= limit);
    cands.sort((x, y) => {
      // A healthy swarm first: a light file in a small swarm is slower than a big one in a large
      // swarm, whatever the connection (switching there made playback worse, not better)
      const t = tier(y.s) - tier(x.s);
      if (t) return t;
      const rc = Number(riskyCodec(x.s)) - Number(riskyCodec(y.s)); // H.264 before AV1/HEVC/10-bit
      if (rc) return rc;
      const w = Number(webReadyFile(y.s)) - Number(webReadyFile(x.s)); // MP4 plays at once; MKV may need its end first
      if (w) return w;
      const fx = Number(x.r <= budget), fy = Number(y.r <= budget);
      if (fx !== fy) return fy - fx; // keeps up with this connection
      const k = Number(qualityOf(x.s) === 'Unknown') - Number(qualityOf(y.s) === 'Unknown'); // a labelled release
      if (k) return k;
      if (fx && fy) return y.r - x.r; // both fit: the better picture
      if (!fx && !fy && Math.min(x.r, y.r) < Math.max(x.r, y.r) * 0.85) return x.r - y.r; // neither fits: the lighter
      return seeds(y.s) - seeds(x.s);
    });
    return cands.map((c) => c.s);
  }, [session, duration]);

  /**
   * Listed seeder counts are often stale, so the next few candidates are tried for real while the
   * current one struggles: each joins its swarm (metadata and peers only, no video data), and the
   * switch goes to whichever actually has peers.
   */
  const swarm = useRef(new Map<SourcedStream, { peers: number; speed: number; at: number }>());
  const probing = useRef(new Set<SourcedStream>());
  const probeNext = useCallback((list: SourcedStream[]) => {
    for (const s of list.filter((x) => x.infoHash).slice(0, 3)) {
      const seen = swarm.current.get(s);
      // one check per source at a time, at most every 15 s (open requests block the video's own)
      if (probing.current.has(s) || (seen && Date.now() - seen.at < 15_000)) continue;
      probing.current.add(s);
      fetch(torrentPath(s.infoHash!, s.fileIdx, '/stats'), { signal: AbortSignal.timeout(20_000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((st: { peers?: number; downloadSpeed?: number } | null) => { swarm.current.set(s, { peers: st?.peers ?? 0, speed: st?.downloadSpeed ?? 0, at: Date.now() }); })
        .catch(() => swarm.current.set(s, { peers: 0, speed: 0, at: Date.now() }))
        .finally(() => probing.current.delete(s));
    }
  }, []);
  const chooseNext = useCallback((current: SourcedStream, ratio: number | null, lighterOnly = false, anyWeight = false) => {
    const list = rankNext(current, ratio, lighterOnly, anyWeight);
    probeNext(list);
    // Of the ones tried, the best-connected; a swarm that turned out empty is skipped
    const tried3 = list.slice(0, 3).filter((s) => swarm.current.has(s));
    // A lighter version only helps from a swarm at least half as strong as this one
    const minPeers = lighterOnly ? Math.max(5, Math.round((statsRef.current?.peers ?? 0) / 2)) : 3;
    const good = tried3.filter((s) => swarm.current.get(s)!.peers >= minPeers).sort((a, b) => swarm.current.get(b)!.peers - swarm.current.get(a)!.peers);
    if (good.length) return good[0];
    // Only a source known to have peers: jumping to one nobody has checked can land on a dead swarm
    return lighterOnly ? null : tried3.find((s) => swarm.current.get(s)!.peers > 0) ?? null;
  }, [rankNext, probeNext]);

  // ---------- slow or dead torrent: move to the next good source on its own ----------
  const tried = useRef(new Set<SourcedStream>());
  const live = useRef({ waiting, stats, time, error });
  live.current = { waiting, stats, time, error };
  useEffect(() => {
    if (!session || !stream || isLive || !(stream.infoHash || stream.torrentUrl)) return;
    tried.current.add(stream);
    let since: number | null = null;
    // Progress = new data reaching the server for this file, the video's buffer growing, or the
    // playhead moving. A source is only dropped when none of those happened for a while: a missing
    // stats reply or one slow moment is not a dead source, and switching restarts from zero.
    let progressAt = Date.now();
    let last = { dl: -1, buf: 0, time: 0 };
    let slowSince: number | null = null;
    const t = setInterval(() => {
      if (casting.current) { progressAt = Date.now(); since = null; slowSince = null; return; }
      const { waiting: w, stats: st, time: now, error: err } = live.current;
      const v = videoRef.current;
      const buf = v && v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
      const dl = st?.downloaded ?? last.dl;
      if ((last.dl >= 0 && dl > last.dl + 64 * 1024) || buf > last.buf + 0.2 || now > last.time + 0.2) progressAt = Date.now();
      last = { dl: Math.max(dl, last.dl), buf, time: now };
      if (!w && !err) { since = null; slowSince = null; return; }
      if (since === null) probeNext(rankNext(stream, keepUp.current, false, true));
      since ??= Date.now();
      // Moving, but too slowly to ever play (under 30 KB/s for a minute while waiting)
      if (st && st.downloadSpeed < 30_000) slowSince ??= Date.now(); else slowSince = null;
      const started = Boolean(v?.played.length) || now > 0.5;
      const stalledFor = Date.now() - progressAt;
      const stuck = stalledFor > (started ? 30_000 : 45_000);
      const crawling = slowSince !== null && Date.now() - slowSince > 60_000;
      if (!err && !stuck && !crawling) return;
      const next = chooseNext(stream, keepUp.current, false, Boolean(err) || stuck);
      if (!next) return;
      clearInterval(t);
      setToast(err ? 'That source couldn\u2019t play, trying another…' : stuck && !started ? 'That source isn\u2019t starting, trying another…' : 'That source is slow, switching to a faster one…');
      window.setTimeout(() => setToast(null), 4000);
      startPlayback({ ...session, stream: next, startAt: now });
    }, 2000);
    return () => clearInterval(t);
  }, [session, stream, isLive, startPlayback, chooseNext, probeNext, rankNext]);

  const lastSeek = useRef(0);

  const [lighter, setLighter] = useState<SourcedStream | null>(null);
  useEffect(() => {
    setLighter(null);
    if (!session || !stream || isLive) return;
    let since: number | null = null;
    const t = setInterval(() => {
      const ratio = keepUp.current;
      const { waiting: w } = live.current;
      // Can't keep up while it plays or loads ahead; or the wait to load ahead is over 2 minutes
      const longWait = holdRef.current > 120;
      const struggling = (ratio !== null && ratio < 0.9 && (w || holdRef.current > 0)) || longWait;
      if (!struggling) { since = null; return; }
      since ??= Date.now();
      const next = chooseNext(stream, ratio ?? (longWait ? 0.5 : null), true);
      setLighter(next);
      if (!next) return;
      // Streaming on this computer, a slow film means a slow swarm, not a slow connection: don't
      // let one weak torrent make every next film start in a lighter version
      if (ratio !== null && !streamingLocally()) reportBandwidth((neededRate(stream, duration || 6600) ?? 0) * ratio);
      // Switch by itself after ~30 s of struggling, unless they asked to keep full quality
      if (profile?.prefs.keepQuality || Date.now() - since < 30_000) return;
      clearInterval(t);
      const size = streamHints(next).bytes;
      const q = qualityOf(next) === 'Unknown' ? '' : ` ${qualityOf(next)}`;
      setToast(`Your connection is slow, so Ember switched to a lighter${q}${size ? ` (${formatBytes(size)})` : ''} version to keep playing`);
      window.setTimeout(() => setToast(null), 6000);
      tried.current.add(stream);
      startPlayback({ ...session, stream: next, startAt: live.current.time });
    }, 2000);
    return () => clearInterval(t);
  }, [session, stream, isLive, chooseNext, duration, profile?.prefs.keepQuality, startPlayback]);

  // ---------- load ahead: keep the quality, fetch ahead into temporary storage, play without stopping ----------
  const [saved, setSaved] = useState<LoadAheadStatus | null>(null);
  const [hold, setHold] = useState<{ need: number; ahead: number; eta: number } | null>(null);
  holdRef.current = hold?.eta ?? 0;
  const playAnyway = useRef(false);
  useEffect(() => {
    setSaved(null); setHold(null); playAnyway.current = false;
    const v = videoRef.current;
    if (!v || !source || source.kind !== 'native' || !stream?.infoHash || isLive || profile?.prefs.reduceData || !loadAheadAvailable()) return;
    if (new URL(source.url, location.href).origin !== location.origin) return; // the service worker only sees this site's requests
    let la: LoadAhead | null = null;
    let holding = false;
    const begin = () => {
      if (la) return;
      la = new LoadAhead(source.url, setSaved);
      la.seekFraction(v.duration ? v.currentTime / v.duration : 0);
      void la.start().catch(() => {});
    };
    // Only once the film is playing: loading ahead before the first frame competed with the
    // player's own first requests (the browser allows few at once) and delayed the start.
    // Then right away on a slow or unknown connection; otherwise only once playback stalls.
    const decide = () => {
      const bytes = streamHints(stream).bytes;
      const bitrate = bytes && v.duration ? (bytes * 8) / v.duration : undefined;
      const bw = bandwidth();
      if (bw === undefined || !bitrate || bw < bitrate * 3) begin();
    };
    const onWaiting = () => { if (v.played.length && Date.now() - lastSeek.current > 4000) begin(); };
    let decideTimer: ReturnType<typeof setTimeout> | undefined;
    const onPlaying = () => { clearTimeout(decideTimer); decideTimer = setTimeout(decide, 5000); };
    const onSeeking = () => { if (la && v.duration) la.seekFraction(v.currentTime / v.duration); };
    v.addEventListener('playing', onPlaying, { once: true });
    v.addEventListener('waiting', onWaiting);
    v.addEventListener('seeking', onSeeking);
    const onLeave = () => { void la?.clear(); }; // closing the tab clears it too (and app start, as a backstop)
    window.addEventListener('pagehide', onLeave);

    // If the download is slower than the film, wait until enough is loaded to play to the end
    const tick = setInterval(() => {
      if (!la || !v.duration) return;
      const st = la.status;
      if (st.total) la.follow((v.currentTime / v.duration) * st.total);
      if (!st.total || !st.rate) return;
      la.runningSince ??= Date.now();
      if (st.done) { if (holding) { holding = false; setHold(null); void v.play().catch(() => {}); } return; }
      if (!streamingLocally()) reportBandwidth(st.rate * 8);
      const bytesPerSec = st.total / v.duration;
      keepUp.current = st.rate / bytesPerSec; // the exact answer while loading ahead
      const pos = (v.currentTime / v.duration) * st.total;
      // a phone or TV holds a limited window, so never wait for more than fits in it
      const need = Math.min(la.budget * 0.8, st.rate >= bytesPerSec * 1.05 ? 2 * CHUNK : (st.total - pos) * (1 - st.rate / bytesPerSec) * 1.1 + 2 * CHUNK);
      const ahead = la.aheadOf(pos);
      if (holding) {
        if (playAnyway.current) { holding = false; setHold(null); return; }
        if (ahead >= need) { holding = false; setHold(null); void v.play().catch(() => {}); }
        else setHold({ need, ahead, eta: (need - ahead) / st.rate });
      } else if (!playAnyway.current && live.current.waiting && !v.paused && ahead < need && Date.now() - lastSeek.current > 4000
        // a rate measured over 20 s, not the first seconds while the swarm is still connecting
        && Date.now() - la.runningSince > 20_000) {
        holding = true;
        v.pause();
        setHold({ need, ahead, eta: (need - ahead) / st.rate });
      }
    }, 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(decideTimer);
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('waiting', onWaiting);
      v.removeEventListener('seeking', onSeeking);
      window.removeEventListener('pagehide', onLeave);
      void la?.clear(); // temporary: nothing stays once you stop watching or switch stream
    };
  }, [source, stream, isLive, profile?.prefs.reduceData]);

  // ---------- save progress ----------
  const nextVideoRef = useRef<{ id: string; season?: number; episode?: number; title?: string }>();
  const persist = useCallback(() => {
    const v = videoRef.current;
    if (!session || !progressId || isLive || !v || !duration || time < 5) return;
    const { meta, video, addonId } = session;
    saveProgress({
      id: progressId, type: meta.type, name: meta.name, poster: meta.poster, background: meta.background, releaseInfo: meta.releaseInfo, addonId,
      videoId: video?.id, episodeLabel: video ? `S${video.season} E${video.episode} · ${video.title}` : undefined,
      position: time, duration,
      nextVideoId: nextVideoRef.current?.id,
      nextEpisodeLabel: nextVideoRef.current ? `S${nextVideoRef.current.season} E${nextVideoRef.current.episode}${nextVideoRef.current.title ? ` · ${nextVideoRef.current.title}` : ''}` : undefined,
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
    report.activity(socialItem(), secs);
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

  // ---------- Ember Social: tell friends what you're watching ----------
  const timeRef = useRef({ time: 0, duration: 0 });
  timeRef.current = { time, duration };
  const socialItem = useCallback((): SocialItem => {
    const m = session!.meta, v = session!.video;
    return {
      id: m.id, type: m.type, name: m.name, poster: m.poster ?? null, background: m.background ?? null,
      episodeLabel: v ? `S${v.season} E${v.episode}${v.title ? ` · ${v.title}` : ''}` : null,
      position: Math.round(timeRef.current.time), duration: Math.round(timeRef.current.duration || 0),
    };
  }, [session]);
  useEffect(() => {
    if (!session || !playing) return;
    report.now(socialItem());
    const t = setInterval(() => { if (!videoRef.current?.paused) report.now(socialItem()); }, 30000);
    return () => clearInterval(t);
  }, [session, playing, socialItem]);
  useEffect(() => {
    const bye = () => report.stop();
    window.addEventListener('pagehide', bye);
    return () => { window.removeEventListener('pagehide', bye); report.stop(); };
  }, []);

  // ---------- subtitles ----------
  const flash = (msg: string) => { setToast(msg); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), 1400); };
  const toastTimer = useRef<number>();
  const preferredLang = profile?.prefs.subtitles ?? 'en';
  useEffect(() => {
    if (!session) return;
    let alive = true;
    setSubTracks([]); setSubId('off'); setCues([]); setSubDelay(0);
    const subId0 = session.video?.id ?? session.meta.id;
    const add = (found: SubTrack[]) => alive && found.length && setSubTracks((cur) => {
      const seen = new Set(cur.map((t) => t.id));
      return sortTracks([...cur, ...found.filter((t) => !seen.has(t.id))], preferredLang);
    });
    void fetchAddonSubtitles(addons, session.meta.type, subId0).then(add);
    if (stream?.infoHash) void fetchTorrentSubtitles(stream.infoHash).then(add);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.meta.id, session?.video?.id, stream?.infoHash, addons.length]);

  // HLS (live TV / adaptive streams) can carry its own subtitle tracks.
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || source?.kind !== 'hls') return;
    const onTracks = () => setSubTracks((cur) => sortTracks([
      ...cur.filter((t) => t.hlsIndex === undefined),
      ...hls.subtitleTracks.map((t, i) => ({ id: `hls:${i}`, lang: t.lang ?? 'und', label: t.name || languageName(t.lang ?? 'und'), source: 'Stream', hlsIndex: i })),
    ], preferredLang));
    hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, onTracks);
    return () => { hls.off(Hls.Events.SUBTITLE_TRACKS_UPDATED, onTracks); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, levels]);

  const chooseSub = useCallback(async (id: string) => {
    setSubId(id);
    setCues([]); setSubText([]);
    const hls = hlsRef.current;
    if (hls) { hls.subtitleTrack = -1; hls.subtitleDisplay = false; }
    if (id === 'off') return;
    lastSubId.current = id;
    const track = subTracks.find((t) => t.id === id);
    if (!track) return;
    if (track.hlsIndex !== undefined && hls) { hls.subtitleTrack = track.hlsIndex; return; }
    setSubLoading(true);
    try { setCues(await loadCues(track)); }
    catch { flash('Couldn’t load those subtitles'); setSubId('off'); }
    finally { setSubLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTracks]);

  // Auto-select subtitles in the profile's language when "subtitles on" is set.
  const autoPicked = useRef<string>();
  useEffect(() => {
    if (!profile?.prefs.subtitlesOn || subId !== 'off' || !subTracks.length) return;
    const key = `${session?.meta.id}|${session?.video?.id}`;
    if (autoPicked.current === key) return;
    const match = subTracks.find((t) => toIso1(t.lang) === toIso1(preferredLang));
    if (match) { autoPicked.current = key; void chooseSub(match.id); }
  }, [subTracks, subId, profile?.prefs.subtitlesOn, preferredLang, session, chooseSub]);

  const loadLocalSub = async (f: File) => {
    const parsed = parseSubtitles(await f.text());
    if (!parsed.length) return flash('That file has no subtitles we can read');
    const t: SubTrack = { id: `local:${f.name}`, lang: 'und', label: f.name.replace(/\.(srt|vtt)$/i, ''), source: 'Your device', cues: parsed };
    setSubTracks((cur) => [t, ...cur.filter((x) => x.id !== t.id)]);
    setSubId(t.id); setCues(parsed); lastSubId.current = t.id;
    flash('Subtitles loaded');
  };

  // Render the current cue(s). Our own overlay (instead of <track>) avoids CORS issues, works with
  // remuxed streams (time offset) and lets people resize, restyle and re-sync subtitles.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || subId === 'off') { setSubText([]); return; }
    const track = subTracks.find((t) => t.id === subId);
    if (track?.hlsIndex !== undefined) {
      // hls.js puts its cues in a hidden native text track; mirror them into the overlay.
      const tt = () => [...v.textTracks].find((x) => x.mode !== 'disabled' && (x.kind === 'subtitles' || x.kind === 'captions'));
      const onCue = () => {
        const t = tt(); if (!t) return;
        t.mode = 'hidden';
        setSubText([...(t.activeCues ?? [])].map((c) => (c as VTTCue).text));
      };
      const id = window.setInterval(onCue, 250);
      return () => window.clearInterval(id);
    }
    if (!cues.length) return;
    let raf = 0, last = '';
    const loop = () => {
      const now = v.currentTime + (source?.kind === 'remux' ? offset : 0);
      const lines = activeCues(cues, now, subDelay).map((c) => c.text);
      const key = lines.join('\u0000');
      if (key !== last) { last = key; setSubText(lines); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cues, subId, subDelay, offset, source, subTracks]);

  const toggleSubs = () => {
    if (subId !== 'off') { void chooseSub('off'); flash('Subtitles off'); return; }
    const pick = (lastSubId.current && subTracks.find((t) => t.id === lastSubId.current))
      || subTracks.find((t) => toIso1(t.lang) === toIso1(preferredLang)) || subTracks[0];
    if (pick) { void chooseSub(pick.id); flash(`Subtitles: ${pick.label}`); }
    else flash('No subtitles found — load a file from the menu');
  };
  const nudgeDelay = (d: number) => setSubDelay((x) => { const n = Math.round((x + d) * 10) / 10; flash(`Subtitle delay ${n > 0 ? '+' : ''}${n.toFixed(1)}s`); return n; });
  const changeSpeed = (dir: 1 | -1 | 0, exact?: number) => {
    const v = videoRef.current; if (!v || isLive) return;
    const i = SPEEDS.indexOf(speed);
    const next = exact ?? SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 2 : i) + dir))];
    v.playbackRate = next; setSpeed(next); flash(`Speed ${next}×`);
  };
  useEffect(() => { const v = videoRef.current; if (v) v.playbackRate = speed; }, [source, speed]);

  // ---------- next episode ----------
  // (nextVideoRef lets progress saving, defined earlier, know what comes next.)
  const nextVideo = useMemo(() => {
    const vids = session?.meta.videos ?? [];
    const i = vids.findIndex((x) => x.id === session?.video?.id);
    const n = i >= 0 ? vids[i + 1] : undefined;
    return n && (!n.released || new Date(n.released).getTime() < Date.now()) ? n : undefined;
  }, [session]);

  nextVideoRef.current = nextVideo;

  /** Play another episode of this show: best stream, from the same addon when it has one. */
  const playVideo = useCallback(async (video: Video) => {
    if (!session || !profile) return;
    setStatus(`Loading S${video.season}E${video.episode}…`);
    setWaiting(true);
    const found = rankStreams(await fetchStreams(addons, session.meta.type, video.id), profile.prefs.quality, { bandwidth: bandwidth(), runtimeSec: runtimeSeconds(session.meta.runtime, 'series'), keepQuality: profile.prefs.keepQuality });
    const sameAddon = found.find((s) => s.addonId === session.stream.addonId) ?? found[0];
    if (sameAddon) startPlayback({ ...session, video, stream: sameAddon, alternatives: found, startAt: 0 });
    else { setToast('No streams found for that episode yet'); window.setTimeout(() => setToast(null), 4000); setWaiting(false); }
  }, [session, profile, addons, startPlayback]);

  const playNext = useCallback(async (manual = false) => {
    if (!session || !nextVideo || !profile || (!manual && !profile.prefs.autoplayNext)) return;
    await playVideo(nextVideo);
  }, [session, nextVideo, profile, playVideo]);

  // ---------- episodes drawer ----------
  const [episodesOpen, setEpisodesOpen] = useState(false);
  const hasEpisodes = (session?.meta.videos?.length ?? 0) > 1 && !isLive;
  const watchedEpisodes = useMemo(() => new Set(Object.values(profile?.watchLog ?? {}).filter((e) => e.id === session?.meta.id).flatMap((e) => e.videos ?? [])), [profile?.watchLog, session?.meta.id]);

  // ---------- controls ----------
  const toggle = () => { const v = videoRef.current; if (!v || casting.current) return; v.paused ? void v.play() : v.pause(); };
  const seekTo = (t: number) => {
    lastSeek.current = Date.now();
    const v = videoRef.current;
    if (!v || isLive || casting.current) return;
    t = Math.max(0, Math.min(duration || t, t));
    if (source?.kind === 'remux') {
      // Seeking inside the already-remuxed window is instant; otherwise restart ffmpeg at the new offset.
      if (t >= offset && t <= buffered) { v.currentTime = t - offset; return; }
      setOffset(Math.floor(t));
      setTime(t);
      v.src = remuxUrl(source, t);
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
  /** Switch the spoken language: restart the conversion at the same moment with that audio track. */
  const chooseAudio = (index: number) => {
    setMenu(false);
    const v = videoRef.current;
    if (!v || !stream?.infoHash || index === audioIdx) return;
    audioPick.current = index;
    setAudioIdx(index);
    const t = time;
    if (source?.kind === 'remux') {
      setOffset(Math.floor(t));
      v.src = remuxUrl(source, t);
      void v.play().catch(() => {});
    } else {
      const decodable = probe?.videoCodec ? canDecodeVideo(probe.videoCodec, probe.pixFmt) : true;
      resumeOverride.current = t;
      setSource({ kind: 'remux', base: torrentPath(stream.infoHash, stream.fileIdx), duration: probe?.duration || duration || 0, transcode: !decodable, hevc: probe?.videoCodec === 'hevc' });
    }
  };
  const chooseHlsAudio = (i: number) => { setMenu(false); if (hlsRef.current) { hlsRef.current.audioTrack = i; setHlsAudioIdx(i); } };
  const setHlsLevel = (l: number) => { if (hlsRef.current) { hlsRef.current.currentLevel = l; setLevel(l); } setMenu(false); };
  const switchStream = (s: SourcedStream) => { setMenu(false); if (session) startPlayback({ ...session, stream: s, startAt: isLive ? 0 : time }); };

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tgt = e.target as HTMLElement;
      if (tgt.tagName === 'INPUT' && (tgt as HTMLInputElement).type !== 'range') return;
      if (e.ctrlKey || e.metaKey || e.altKey || helpOpen || sharing) return;
      const v = videoRef.current;
      if (!v) return;
      const raw = e.key;
      const k = raw.toLowerCase();
      let handled = true;
      if (k === ' ' || k === 'k') toggle();
      else if (k === 'f') void toggleFs();
      else if (k === 'm') { v.muted = !v.muted; flash(v.muted ? 'Muted' : 'Sound on'); }
      else if (k === 'arrowright' || k === 'l') skip(k === 'l' ? 10 : e.shiftKey ? 30 : 10);
      else if (k === 'arrowleft' || k === 'j') skip(k === 'j' ? -10 : e.shiftKey ? -30 : -10);
      else if (k === 'arrowup') { v.volume = Math.min(1, v.volume + 0.1); v.muted = false; flash(`Volume ${Math.round(v.volume * 100)}%`); }
      else if (k === 'arrowdown') { v.volume = Math.max(0, v.volume - 0.1); flash(`Volume ${Math.round(v.volume * 100)}%`); }
      else if (/^[0-9]$/.test(raw) && duration && !isLive) seekTo((Number(raw) / 10) * duration);
      else if (raw === 'Home' && !isLive) seekTo(0);
      else if (raw === 'End' && !isLive && duration) seekTo(duration - 5);
      else if (raw === '>' || raw === '.' && e.shiftKey) changeSpeed(1);
      else if (raw === '<' || raw === ',' && e.shiftKey) changeSpeed(-1);
      else if (k === 'c') toggleSubs();
      else if (raw === ']') nudgeDelay(0.1);
      else if (raw === '[') nudgeDelay(-0.1);
      else if (k === 'n') { if (nextVideo) void playNext(true); else handled = false; }
      else if (k === 'e') { if (hasEpisodes) setEpisodesOpen((o) => !o); else handled = false; }
      else if (k === 'p') pip();
      else if (k === 's') { v.pause(); setSharing(true); }
      else if (k === 'i') setShowStats((x) => !x);
      else if (raw === '?') openHelp(true);
      else if (k === 'escape') { if (episodesOpen) setEpisodesOpen(false); else if (menu) setMenu(false); else if (!document.fullscreenElement) leave(); }
      else handled = false;
      if (handled) e.preventDefault();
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
      id="moto-player"
      className={`fixed inset-0 z-50 select-none bg-black ${uiVisible ? '' : 'cursor-none'}`}>
      {source?.kind === 'youtube' ? (
        <iframe src={`https://www.youtube-nocookie.com/embed/${source.id}?autoplay=1`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="h-full w-full" />
      ) : (
        <video ref={videoRef} playsInline autoPlay preload="auto" className="h-full w-full" onClick={toggle} onDoubleClick={() => void toggleFs()} />
      )}

      <input ref={fileRef} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" className="hidden" aria-label="Load subtitles file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadLocalSub(f); e.target.value = ''; }} />

      {/* Subtitles */}
      {subText.length > 0 && source?.kind !== 'youtube' && (
        <div className={`pointer-events-none absolute inset-x-0 flex justify-center px-6 text-center transition-all ${uiVisible ? 'bottom-32 sm:bottom-36' : 'bottom-10 sm:bottom-14'}`}>
          <p className={`max-w-4xl whitespace-pre-line font-semibold leading-snug ${SUB_SIZE[profile?.prefs.subtitleSize ?? 'md']}`}>
            {subText.map((l, i) => <span key={i} className={`${SUB_STYLE[profile?.prefs.subtitleStyle ?? 'shadow']} block`} dangerouslySetInnerHTML={{ __html: sanitizeCue(l) }} />)}
          </p>
        </div>
      )}

      {toast && <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-semibold backdrop-blur">{toast}</div>}

      {showStats && (
        <div className="absolute left-4 top-24 z-10 w-64 rounded-xl bg-black/75 p-3 font-mono text-[11px] leading-relaxed text-ink-300 backdrop-blur sm:left-6">
          <p className="mb-1 font-sans text-xs font-bold text-white">Stream stats <span className="font-normal text-ink-400">(i to close)</span></p>
          <p>source: {source?.kind}{stream.infoHash ? ' · p2p' : ''}</p>
          <p className="text-white">started in: {startClock.current.took === null ? 'starting…' : `${startClock.current.took.toFixed(1)} s`}</p>
          {stats && <><p>peers: {stats.peers}</p><p>speed: {formatSpeed(stats.downloadSpeed)}</p><p>cached: {Math.round((stats.progress ?? 0) * 100)}%</p>{stats.fileName && <p className="truncate">file: {stats.fileName}</p>}</>}
          <p>buffer ahead: {Math.max(0, buffered - time).toFixed(1)}s</p>
          {videoRef.current?.videoHeight ? <p>resolution: {videoRef.current.videoWidth}×{videoRef.current.videoHeight}</p> : null}
          <p>speed: {speed}× · subs: {subId === 'off' ? 'off' : subTracks.find((t) => t.id === subId)?.label}{subDelay ? ` (${subDelay > 0 ? '+' : ''}${subDelay}s)` : ''}</p>
        </div>
      )}

      {/* Buffering / connecting */}
      {(waiting || !source || hold) && !error && source?.kind !== 'youtube' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-black/50 px-6 py-5 backdrop-blur">
            <MotoLoader size={76} progress={hold ? hold.ahead / hold.need : loadProgress} />
            <p className="text-sm font-medium">{hold ? 'Loading ahead so it plays without stopping' : source ? 'Buffering…' : status}</p>
            {hold && <p className="text-xs text-ink-300">{Math.round((hold.ahead / hold.need) * 100)}% · about {hold.eta >= 5400 ? `${Math.floor(hold.eta / 3600)} h ${Math.round((hold.eta % 3600) / 60)} min` : hold.eta > 90 ? `${Math.ceil(hold.eta / 60)} min` : `${Math.max(1, Math.round(hold.eta))} s`} left</p>}
            {hold && (
              <button className="btn-ghost pointer-events-auto mt-1 text-xs" onClick={() => { playAnyway.current = true; setHold(null); void videoRef.current?.play().catch(() => {}); }}>
                <Play className="h-3.5 w-3.5 fill-white" />Play now (it may pause to load)
              </button>
            )}
            {lighter && (
              <button className="btn-primary pointer-events-auto mt-1 text-xs" onClick={() => { tried.current.add(stream!); setLighter(null); switchStream(lighter); }}>
                <Zap className="h-3.5 w-3.5" />Play a lighter version ({[qualityOf(lighter) === 'Unknown' ? '' : qualityOf(lighter), streamHints(lighter).bytes ? formatBytes(streamHints(lighter).bytes) : ''].filter(Boolean).join(', ') || 'smaller file'})
              </button>
            )}
            {lighter && !profile?.prefs.keepQuality && <p className="text-[11px] text-ink-400">Your connection can't keep up with this file</p>}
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
              <button className="btn-ghost" onClick={leave}>Back</button>
            </div>
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className={`safe-top absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 to-transparent p-4 transition-opacity sm:p-6 ${uiVisible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <div className="flex items-center gap-3">
          <button onClick={leave} className="btn-icon" aria-label="Back"><ArrowLeft /></button>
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
              {saved && saved.total > 0 && <span className="inline-flex items-center gap-1.5 text-emerald-300" title="Loaded ahead so it plays without stopping. Cleared when you close the player."><Download className="h-3.5 w-3.5" />{saved.done ? 'Fully loaded' : `${Math.round((saved.loaded / saved.total) * 100)}% loaded`}</span>}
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
            {/* Volume: speaker pill that opens a slider on hover or keyboard focus */}
            <div className="group/vol ml-2 hidden h-10 items-center rounded-full pr-1 transition-colors duration-200 hover:bg-white/10 focus-within:bg-white/10 sm:flex">
              <button onClick={() => { const v = videoRef.current; if (v) v.muted = !v.muted; }}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-white transition hover:text-moto-300 active:scale-90"
                aria-label={muted || volume === 0 ? 'Unmute (m)' : 'Mute (m)'} title={muted || volume === 0 ? 'Unmute (m)' : 'Mute (m)'}>
                {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : volume < 0.5 ? <Volume1 className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <div className="flex w-0 items-center gap-3 overflow-hidden opacity-0 transition-all duration-300 ease-out group-hover/vol:w-[9.5rem] group-hover/vol:pl-1 group-hover/vol:pr-3 group-hover/vol:opacity-100 group-focus-within/vol:w-[9.5rem] group-focus-within/vol:pl-1 group-focus-within/vol:pr-3 group-focus-within/vol:opacity-100">
                <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume} aria-label="Volume"
                  onChange={(e) => { const v = videoRef.current; if (v) { v.volume = Number(e.target.value); v.muted = false; } }}
                  className="vol w-24 shrink-0" style={{ ['--v' as string]: `${Math.round((muted ? 0 : volume) * 100)}%` }} />
                <span className="w-8 shrink-0 text-right text-xs font-semibold tabular-nums text-ink-300">{Math.round((muted ? 0 : volume) * 100)}</span>
              </div>
            </div>

            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              {nextVideo && <button onClick={() => void playNext(true)} className="btn-ghost hidden sm:inline-flex"><SkipForward className="h-4 w-4" />Next episode</button>}
              {hasEpisodes && <button onClick={() => { setMenu(false); setEpisodesOpen((o) => !o); }} className={`btn-icon bg-transparent ${episodesOpen ? 'text-moto-400' : ''}`} aria-label="Episodes (e)" title="Episodes (e)"><ListVideo className="h-5 w-5" /></button>}
              <div className="relative">
                <button onClick={() => setMenu((m) => (m === 'subs' ? false : 'subs'))} className={`btn-icon bg-transparent ${subId !== 'off' ? 'text-moto-400' : ''}`} aria-label="Subtitles (c)" title="Subtitles (c)">
                  {subLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Subtitles className="h-5 w-5" />}
                </button>
                {menu === 'subs' && (
                  <div className="absolute bottom-14 right-0 max-h-[60vh] w-[min(88vw,340px)] overflow-y-auto rounded-2xl border border-white/10 bg-ink-900/95 p-2 shadow-2xl backdrop-blur-xl">
                    <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Subtitles</p>
                    <button onClick={() => void chooseSub('off')} className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${subId === 'off' ? 'text-moto-400' : ''}`}>Off</button>
                    {subTracks.map((t) => (
                      <button key={t.id} onClick={() => void chooseSub(t.id)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${subId === t.id ? 'text-moto-400' : ''}`}>
                        <span className="min-w-0 flex-1 truncate">{t.label}</span><span className="shrink-0 text-[11px] text-ink-400">{t.source}</span>
                      </button>
                    ))}
                    {!subTracks.length && <p className="px-3 py-2 text-xs text-ink-400">No subtitles found for this title yet. Add the OpenSubtitles addon, or load a file.</p>}
                    <button onClick={() => fileRef.current?.click()} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10"><Upload className="h-4 w-4" />Load .srt / .vtt from device</button>
                    {subId !== 'off' && (<>
                      <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-ink-400">Sync <span className="normal-case tracking-normal">([ and ])</span></p>
                      <div className="flex items-center gap-2 px-3 py-1">
                        <button onClick={() => nudgeDelay(-0.1)} className="btn-icon h-8 w-8" aria-label="Subtitles earlier"><Minus className="h-4 w-4" /></button>
                        <span className="flex-1 text-center text-sm tabular-nums">{subDelay > 0 ? '+' : ''}{subDelay.toFixed(1)} s</span>
                        <button onClick={() => nudgeDelay(0.1)} className="btn-icon h-8 w-8" aria-label="Subtitles later"><Plus className="h-4 w-4" /></button>
                      </div>
                      <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-ink-400">Size</p>
                      <div className="flex gap-1 px-3 pb-2">
                        {(['sm', 'md', 'lg', 'xl'] as const).map((z) => (
                          <button key={z} onClick={() => setPrefs({ subtitleSize: z })} className={`flex-1 rounded-lg py-1.5 text-xs font-bold uppercase ${(profile?.prefs.subtitleSize ?? 'md') === z ? 'bg-moto-600' : 'bg-white/10 hover:bg-white/15'}`}>{z}</button>
                        ))}
                      </div>
                    </>)}
                  </div>
                )}
              </div>
              <div className="relative">
                <button onClick={() => setMenu((m) => (m === 'main' ? false : 'main'))} className="btn-ghost px-3" aria-label="Quality and source">
                  <Settings2 className="h-4 w-4" /><QualityBadge q={levels.length && level >= 0 ? (levels[level].height >= 2000 ? '4K' : levels[level].height >= 1000 ? '1080p' : levels[level].height >= 700 ? '720p' : '480p') : qualityOf(stream)} />
                </button>
                {menu === 'main' && (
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
                    {(probe?.audio?.length ?? 0) > 1 && (<>
                      <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Audio</p>
                      {probe!.audio!.map((a) => {
                        const on = audioIdx === undefined ? (a.default || (!probe!.audio!.some((x) => x.default) && a.index === 0)) : audioIdx === a.index;
                        return <button key={a.index} onClick={() => chooseAudio(a.index)} className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${on ? 'text-moto-400' : ''}`}>{audioLabel(a)}</button>;
                      })}
                    </>)}
                    {hlsAudio.length > 1 && (<>
                      <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Audio</p>
                      {hlsAudio.map((a, i) => (
                        <button key={i} onClick={() => chooseHlsAudio(i)} className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${hlsAudioIdx === i ? 'text-moto-400' : ''}`}>{a.lang ? languageName(a.lang) : a.name}{a.lang && a.name && !a.name.toLowerCase().includes(languageName(a.lang).toLowerCase()) ? ` · ${a.name}` : ''}</button>
                      ))}
                    </>)}
                    {!isLive && (<>
                      <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Speed <span className="normal-case tracking-normal">(&lt; and &gt;)</span></p>
                      <div className="flex flex-wrap gap-1 px-3 pb-1">
                        {SPEEDS.map((x) => <button key={x} onClick={() => changeSpeed(0, x)} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${speed === x ? 'bg-moto-600' : 'bg-white/10 hover:bg-white/15'}`}>{x}×</button>)}
                      </div>
                    </>)}
                    <button onClick={() => { setShowStats((x) => !x); setMenu(false); }} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10">{showStats ? 'Hide' : 'Show'} stream stats <span className="text-xs text-ink-400">(i)</span></button>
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
              {source && !isLive && (
                <CastControl
                  videoRef={videoRef}
                  url={source.kind === 'remux' ? source.base : source.url}
                  title={session?.video?.title ? `${session.meta.name} · ${session.video.title}` : session?.meta.name ?? 'Ember'}
                  poster={session?.meta.poster}
                  fileName={stats?.fileName}
                  duration={duration}
                  getTime={() => live.current.time}
                  onCasting={(on) => { casting.current = on; }}
                  onResume={(at) => { seekTo(at); void videoRef.current?.play().catch(() => {}); }}
                  notify={(m) => { setToast(m); window.setTimeout(() => setToast(null), 6000); }}
                />
              )}
              {'pictureInPictureEnabled' in document && <button onClick={pip} className="btn-icon hidden bg-transparent sm:inline-flex" aria-label="Picture in picture"><PictureInPicture2 className="h-5 w-5" /></button>}
              <button onClick={() => openHelp(true)} className="btn-icon hidden bg-transparent lg:inline-flex" aria-label="Keyboard shortcuts (?)" title="Keyboard shortcuts (?)"><Keyboard className="h-5 w-5" /></button>
              <button onClick={() => void toggleFs()} className="btn-icon bg-transparent" aria-label="Fullscreen">{fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</button>
            </div>
          </div>
        </div>
      )}
      {hasEpisodes && session && (
        <EpisodesDrawer open={episodesOpen} meta={session.meta} currentId={session.video?.id} watched={watchedEpisodes}
          onPick={(v) => void playVideo(v)} onClose={() => setEpisodesOpen(false)} onOpen={() => { setMenu(false); setEpisodesOpen(true); }} handle={uiVisible} />
      )}
      {sharing && (
        <ShareSheet title="Share what you’re watching" filename="ember-now-watching.png"
          text={`${isLive ? 'Watching live:' : 'Watching'} ${title} on Ember 🔴`}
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

/** Subtitle cues may contain <i>, <b>, <u> and <font> tags; keep the safe styling ones, escape everything else. */
function sanitizeCue(text: string) {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc
    .replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>')
    .replace(/&lt;\/?(font|c|v|ruby|rt|span)[^&]*?&gt;/gi, '')
    .replace(/\{\\an?\d+\}/g, '');
}
