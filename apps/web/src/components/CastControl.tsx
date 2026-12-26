/**
 * Cast to a TV.
 * - Ember app on a computer: the app's own server finds Chromecasts / Google TVs and DLNA smart TVs
 *   (Samsung, LG, Sony…) on the Wi-Fi and the TV plays straight from this computer.
 * - Chrome / Edge on the website: the browser's own Cast picker (Remote Playback API).
 * - Safari: AirPlay.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Cast, Loader2, Pause, Play, RotateCcw, RotateCw, Square, Tv } from 'lucide-react';
import { streamUrl, streamingLocally } from '../lib/server';
import { formatTime } from '../lib/streams';

interface Device { id: string; name: string; kind: 'chromecast' | 'dlna'; model?: string }
interface Status { state: 'playing' | 'paused' | 'loading' | 'idle'; time: number; duration?: number }

type WebkitVideo = HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void };
const isNativeApp = () => Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

/** `/api/torrent/<hash>/<idx>?…` from a stream or conversion address, if it is a torrent on this computer. */
export function torrentPathOf(url: string | undefined): string | undefined {
  if (!url) return;
  const m = url.match(/\/api\/torrent\/[a-f0-9]{40}\/-?\d+/i);
  if (!m) return;
  const q = url.split('?')[1]?.split('&').filter((p) => p.startsWith('tr=')).join('&');
  return m[0] + (q ? `?${q}` : '');
}

export function CastControl({ videoRef, url, title, poster, fileName, duration, getTime, onCasting, onResume, notify }: {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** The address the player is playing (stream or conversion). */
  url?: string;
  title: string;
  poster?: string;
  fileName?: string;
  /** The film's length, when the TV doesn't say. */
  duration?: number;
  /** Where the film is now, in seconds from its start. */
  getTime: () => number;
  onCasting: (on: boolean) => void;
  /** Casting stopped: carry on here from this moment. */
  onResume: (at: number) => void;
  notify: (msg: string) => void;
}) {
  const path = torrentPathOf(url);
  const viaApp = streamingLocally() && Boolean(path);
  const v = videoRef.current as WebkitVideo | null;
  const browserCast = !viaApp && !isNativeApp() && Boolean(v && (v.remote || v.webkitShowPlaybackTargetPicker));

  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [active, setActive] = useState<Device | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const lastTime = useRef(0);
  const api = (p: string, init?: RequestInit) => fetch(`${streamUrl()}/api/cast${p}`, { ...init, headers: { 'content-type': 'application/json' } });

  const look = async () => {
    setDevices(null);
    try {
      const r = await api('/devices');
      setDevices(r.ok ? await r.json() : []);
    } catch { setDevices([]); }
  };

  const castTo = async (d: Device) => {
    setStarting(d.id);
    const at = getTime();
    try {
      const r = await api('/play', { method: 'POST', body: JSON.stringify({ device: d.id, path, title, poster, startAt: at, fileName }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || 'The TV did not start the video');
      videoRef.current?.pause();
      lastTime.current = at;
      setActive(d);
      setOpen(false);
      onCasting(true);
    } catch (e) {
      notify((e as Error).message);
    } finally { setStarting(null); }
  };

  const control = (action: 'play' | 'pause' | 'stop' | 'seek', t?: number) =>
    active ? api(`/${active.id}/control`, { method: 'POST', body: JSON.stringify({ action, t }) }).catch(() => undefined) : undefined;

  const stop = async () => {
    const at = status?.time || lastTime.current;
    await control('stop');
    setActive(null); setStatus(null);
    onCasting(false);
    onResume(at);
  };

  // follow what the TV is doing
  useEffect(() => {
    if (!active) return;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const r = await api(`/${active.id}/status`);
        if (r.ok) { const s: Status = await r.json(); if (s.time > 0) lastTime.current = s.time; setStatus(s); }
      } catch { /* the TV is busy; next time */ } finally { busy = false; }
    };
    void tick();
    const id = window.setInterval(tick, 2000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const browserPrompt = () => {
    const el = videoRef.current as WebkitVideo | null;
    if (!el) return;
    if (el.webkitShowPlaybackTargetPicker && !el.remote) { el.webkitShowPlaybackTargetPicker(); return; }
    el.remote.prompt().catch((e: DOMException) => {
      if (e.name === 'NotAllowedError') return; // closed the picker
      notify(e.name === 'NotFoundError'
        ? 'No TV found. Make sure the TV or Chromecast is on the same Wi-Fi.'
        : 'This video can\u2019t be cast from the browser. The Ember app for Windows can cast any film to Chromecast, Google TV and smart TVs.');
    });
  };

  if (!viaApp && !browserCast) return null;

  return (
    <>
      <div className="relative">
        <button
          onClick={() => { if (!viaApp) return browserPrompt(); if (active) return; setOpen((o) => !o); if (!open) void look(); }}
          className={`btn-icon bg-transparent ${active ? 'text-moto-400' : ''}`} aria-label="Cast to TV" title="Cast to TV">
          <Cast className="h-5 w-5" />
        </button>
        {open && (
          <div className="absolute bottom-12 right-0 z-30 w-72 rounded-xl bg-black/90 p-2 text-sm shadow-xl ring-1 ring-white/10">
            <p className="px-2 py-1 text-xs uppercase tracking-wide text-white/50">Cast to a TV on this Wi-Fi</p>
            {devices === null && <p className="flex items-center gap-2 px-2 py-3 text-white/70"><Loader2 className="h-4 w-4 animate-spin" /> Looking for TVs…</p>}
            {devices?.length === 0 && (
              <div className="px-2 py-2 text-white/70">
                <p>No TVs found.</p>
                <p className="mt-1 text-xs text-white/50">Turn the TV on and connect it to the same Wi-Fi as this computer. Smart TVs may need screen sharing / DLNA switched on in their settings.</p>
                <button onClick={() => void look()} className="mt-2 text-moto-400 hover:underline">Look again</button>
              </div>
            )}
            {devices?.map((d) => (
              <button key={d.id} onClick={() => void castTo(d)} disabled={Boolean(starting)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/10 disabled:opacity-60">
                {starting === d.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Tv className="h-4 w-4 shrink-0" />}
                <span className="min-w-0 flex-1"><span className="block truncate">{d.name}</span><span className="block truncate text-xs text-white/50">{d.kind === 'chromecast' ? 'Chromecast / Google TV' : 'Smart TV (DLNA)'}{d.model ? ` · ${d.model}` : ''}</span></span>
              </button>
            ))}
            {devices && devices.length > 0 && <button onClick={() => void look()} className="mt-1 px-2 py-1 text-xs text-white/50 hover:text-white">Look again</button>}
          </div>
        )}
      </div>

      {active && createPortal(
        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-black/85 text-center" onClick={(e) => e.stopPropagation()}>
          <Cast className="h-12 w-12 text-moto-400" />
          <div>
            <p className="text-white/60">Playing on</p>
            <p className="text-2xl font-semibold">{active.name}</p>
            <p className="mt-1 text-white/60">{title}</p>
          </div>
          <p className="text-lg tabular-nums">
            {status?.state === 'loading' || !status ? 'Starting on the TV…' : `${formatTime(status.time)}${(status.duration || duration) ? ` / ${formatTime(status.duration || duration || 0)}` : ''}`}
          </p>
          <div className="flex items-center gap-3">
            <button onClick={() => void control('seek', Math.max(0, (status?.time ?? lastTime.current) - 10))} className="btn-icon h-12 w-12" aria-label="Back 10 seconds"><RotateCcw className="h-5 w-5" /></button>
            {status?.state === 'paused'
              ? <button onClick={() => void control('play')} className="btn-icon h-14 w-14 bg-moto-500" aria-label="Play on TV"><Play className="h-6 w-6" /></button>
              : <button onClick={() => void control('pause')} className="btn-icon h-14 w-14 bg-moto-500" aria-label="Pause on TV"><Pause className="h-6 w-6" /></button>}
            <button onClick={() => void control('seek', (status?.time ?? lastTime.current) + 30)} className="btn-icon h-12 w-12" aria-label="Forward 30 seconds"><RotateCw className="h-5 w-5" /></button>
          </div>
          <button onClick={() => void stop()} className="btn mt-2 flex items-center gap-2"><Square className="h-4 w-4" /> Stop casting, watch here</button>
          <p className="max-w-sm text-xs text-white/40">Keep Ember open on this computer while you watch: the TV plays the film from it.</p>
        </div>,
        document.getElementById('moto-player') ?? document.body,
      )}
    </>
  );
}
