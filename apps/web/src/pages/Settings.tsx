import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2, Magnet, Server, XCircle, Play, Users, Keyboard, LogOut, FolderOpen, Cloud, CloudOff, KeyRound, Trash2, Monitor, Download } from 'lucide-react';
import { useAuth } from '../store/auth';
import { onSyncStatus, signOut, type SyncStatus } from '../lib/sync';
import { social, SocialError } from '../lib/social';
import { SUBTITLE_LANGUAGES, languageName } from '../lib/subtitles';
import { useShortcutsHelp } from '../components/ShortcutsHelp';
import { useSettings } from '../store/settings';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { usePlayback } from '../store/playback';
import { useAsync } from '../hooks/useAsync';
import { addMagnet, addTorrentFile, checkLocalStreamer, checkServer, findLocalStreamer, serverUrl } from '../lib/server';
import { countryName, flag } from '../lib/geo';
import { formatBytes } from '../lib/streams';
import type { Quality } from '../lib/types';

const QUALITIES: Quality[] = ['4K', '1080p', '720p', '480p'];
const REGIONS = ['KE', 'NG', 'ZA', 'GH', 'EG', 'TZ', 'UG', 'MA', 'RW', 'US', 'GB', 'CA', 'FR', 'DE', 'IN'];

export default function Settings() {
  const profile = useActiveProfile();
  const setPrefs = useProfiles((s) => s.setPrefs);
  const { serverUrl: saved, setServerUrl, socialUrl, setSocialUrl } = useSettings();
  const [draft, setDraft] = useState(saved);
  const [socialDraft, setSocialDraft] = useState(socialUrl);
  const openHelp = useShortcutsHelp((s) => s.set);
  const health = useAsync(() => checkServer(), [saved]);

  if (!profile) return null;
  const p = profile.prefs;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pt-2 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Settings</h1>

      <AccountSection />

      <Section title="Playback" desc={`Preferences for ${profile.name}`}>
        <Field label="Preferred quality" hint="Ember picks the closest stream to this. Lower it on slow or metered connections.">
          <div className="inline-flex flex-wrap gap-2">
            {QUALITIES.map((q) => <button key={q} onClick={() => setPrefs({ quality: q })} className={`chip ${p.quality === q ? 'chip-active' : ''}`}>{q}</button>)}
          </div>
        </Field>
        <Field label="Region" hint="Used for “where to watch” catalogs (Netflix, Showmax, Prime…).">
          <select value={p.region} onChange={(e) => setPrefs({ region: e.target.value })} className="input w-auto">
            {REGIONS.map((r) => <option key={r} value={r}>{flag(r)} {countryName(r)}</option>)}
          </select>
        </Field>
        <Field label="Audio language" hint="For releases with several languages (dubbed or dual audio), Ember starts on this one. You can switch any time from the player's settings button.">
          <select value={p.audioLang ?? 'en'} onChange={(e) => setPrefs({ audioLang: e.target.value })} className="input w-auto">
            <option value="original">Original (as released)</option>
            {SUBTITLE_LANGUAGES.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
        </Field>
        <Toggle label="Autoplay next episode" value={p.autoplayNext} onChange={(v) => setPrefs({ autoplayNext: v })} />
        <Toggle label="Keep full quality on slow internet" hint="Off: Ember plays a lighter version when your connection can't keep up, so it doesn't stop. On: it keeps your chosen quality and waits to load instead." value={p.keepQuality ?? false} onChange={(v) => setPrefs({ keepQuality: v })} />
        <Toggle label="Data saver" hint="Prefer 720p and below, cap live TV at 720p, and don't load movies ahead while playing." value={p.reduceData} onChange={(v) => setPrefs({ reduceData: v, quality: v ? '720p' : p.quality })} />
      </Section>

      <Section title="Subtitles" desc="Ember finds subtitles from your addons (OpenSubtitles is on by default) and from inside torrents. You can also load your own .srt file while watching.">
        <Field label="Subtitle language" hint="Shown first in the player and used when subtitles turn on automatically.">
          <select value={p.subtitles} onChange={(e) => setPrefs({ subtitles: e.target.value })} className="input w-auto">
            {SUBTITLE_LANGUAGES.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
        </Field>
        <Toggle label="Turn subtitles on automatically" hint="When a track in your language is available." value={!!p.subtitlesOn} onChange={(v) => setPrefs({ subtitlesOn: v })} />
        <Field label="Size">
          <div className="inline-flex flex-wrap gap-2">
            {([['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']] as const).map(([k, l]) => <button key={k} onClick={() => setPrefs({ subtitleSize: k })} className={`chip ${(p.subtitleSize ?? 'md') === k ? 'chip-active' : ''}`}>{l}</button>)}
          </div>
        </Field>
        <Field label="Style">
          <div className="flex flex-wrap gap-2">
            {([['shadow', 'Outline', 'text-white [text-shadow:0_0_4px_#000,0_2px_3px_#000]'], ['box', 'Boxed', 'bg-black/80 px-1.5 text-white'], ['yellow', 'Yellow', 'text-yellow-300 [text-shadow:0_0_4px_#000,0_2px_3px_#000]']] as const).map(([k, l, cls]) => (
              <button key={k} onClick={() => setPrefs({ subtitleStyle: k })} className={`grid h-16 w-28 place-items-center rounded-xl bg-gradient-to-br from-sky-800 to-emerald-700 bg-cover ring-2 ${(p.subtitleStyle ?? 'shadow') === k ? 'ring-moto-500' : 'ring-transparent'}`}>
                <span className={`text-sm font-semibold ${cls}`}>{l}</span>
              </button>
            ))}
          </div>
        </Field>
      </Section>

      <Section title="Friends server" desc="Ember Social (following, friends’ activity, rankings) runs on your Ember server by default. To see friends who use a different server, everyone needs to point at the same one.">
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); setSocialUrl(socialDraft.trim()); }} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Users className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input value={socialDraft} onChange={(e) => setSocialDraft(e.target.value)} placeholder={`Default: your streaming server (${serverUrl()})`} className="input pl-10" />
          </div>
          <button className="btn-primary">Save</button>
        </form>
        <p className="text-xs text-ink-400">Use a hosted Ember server (e.g. <code>https://ember.example.com</code>) so friends on any device can find each other.</p>
      </Section>

      <Section title="Keyboard shortcuts" desc="On desktop, almost everything has a shortcut. Press ? anywhere to see them.">
        <button onClick={() => openHelp(true)} className="btn-ghost"><Keyboard className="h-4 w-4" />Show keyboard shortcuts</button>
      </Section>

      <LocalStreaming />

      <Section title="Streaming server" desc="The Ember server handles torrents, live TV proxying and the official addons. The desktop app runs one for you.">
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); setServerUrl(draft.trim()); }} className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Server className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`Default: ${serverUrl()}`} className="input pl-10" />
          </div>
          <button className="btn-primary">Save</button>
        </form>
        <p className="mt-3 flex items-center gap-2 text-sm">
          {health.loading ? <><Loader2 className="h-4 w-4 animate-spin" />Checking…</>
            : health.data ? <><CheckCircle2 className="h-4 w-4 text-emerald-400" />Connected to {serverUrl()} · v{health.data.version}{health.data.catalogs ? <span className="text-ink-400"> · catalogs by {health.data.catalogs === 'trakt' ? 'Trakt' : 'TMDB'}</span> : !health.data.tmdb && <span className="text-amber-300"> · catalogs off: add a free TRAKT_CLIENT_ID to the server</span>}{health.data.omdb === false && <span className="text-ink-400"> · IMDb/Rotten Tomatoes ratings off (no OMDb key)</span>}</>
            : <><XCircle className="h-4 w-4 text-moto-500" /><span className="text-ink-300">Can’t reach {serverUrl()}. Start it with <code>npm start</code> or open the desktop app.</span></>}
        </p>
        <p className="mt-2 text-xs text-ink-400">On a phone, enter your computer’s address, e.g. <code>http://192.168.1.20:11470</code>.</p>
      </Section>

      <MagnetTool />
    </div>
  );
}

const DESKTOP_DOWNLOAD = 'https://github.com/SydneyWamalwa/moto/releases/latest';

/**
 * Movies and episodes download on whichever machine runs the Ember server. The shared cloud server is
 * small, so the Ember desktop app on the viewer's own computer is much faster: it uses their own internet.
 */
function LocalStreaming() {
  const { streamUrl, setStreamUrl } = useSettings();
  const [state, setState] = useState<'idle' | 'finding' | 'on' | 'missing' | 'off-air'>('idle');
  const desktop = window.moto?.desktop;

  useEffect(() => {
    if (!streamUrl || desktop) return;
    void checkLocalStreamer().then((ok) => setState(ok ? 'on' : 'off-air'));
  }, [streamUrl, desktop]);

  const find = async () => {
    setState('finding');
    const url = await findLocalStreamer();
    if (url) { setStreamUrl(url); await checkLocalStreamer(); setState('on'); } else setState('missing');
  };

  return (
    <Section title="Stream on this computer" desc="Movies and episodes download on the machine that streams them. With the Ember app on your computer they come straight over your own internet, so they start faster and stop buffering.">
      {desktop ? (
        <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-400" />You’re using the Ember app: everything streams on this computer.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {streamUrl
              ? <button onClick={() => { setStreamUrl(''); setState('idle'); void checkLocalStreamer(); }} className="btn-ghost">Stop streaming on this computer</button>
              : <button onClick={() => void find()} disabled={state === 'finding'} className="btn-primary">{state === 'finding' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Monitor className="h-4 w-4" />}Use the Ember app on this computer</button>}
            <a href={DESKTOP_DOWNLOAD} target="_blank" rel="noreferrer" className="btn-ghost"><Download className="h-4 w-4" />Get the Ember app for Windows, Mac or Linux</a>
          </div>
          <p className="mt-3 flex items-center gap-2 text-sm">
            {state === 'on' && <><CheckCircle2 className="h-4 w-4 text-emerald-400" />Streaming on this computer ({streamUrl.replace(/^https?:\/\//, '')}).</>}
            {state === 'off-air' && <><XCircle className="h-4 w-4 text-amber-300" /><span className="text-ink-300">The Ember app isn’t running, so Ember is using the cloud server for now. Open the app and this switches back on its own.</span></>}
            {state === 'missing' && <><XCircle className="h-4 w-4 text-moto-500" /><span className="text-ink-300">Couldn’t find the Ember app on this computer. Install it, open it, then try again. If your browser asks to access devices on your network, choose Allow.</span></>}
          </p>
        </>
      )}
    </Section>
  );
}

export function MagnetTool() {
  const nav = useNavigate();
  const start = usePlayback((s) => s.start);
  const [magnet, setMagnet] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof addMagnet>> | null>(null);

  const load = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(''); setResult(null);
    try { setResult(await addMagnet(magnet.trim())); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const openFile = async (f: File) => {
    setErr(''); setResult(null);
    if (/\.torrent$/i.test(f.name) || f.type === 'application/x-bittorrent') {
      setBusy(true);
      try {
        const b64 = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
        setResult(await addTorrentFile(b64));
      } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
      return;
    }
    // A video on this device plays straight from disk; nothing is uploaded.
    const name = f.name.replace(/\.[^.]+$/, '');
    start({ meta: { id: `local:${f.name}:${f.size}`, type: 'movie', name }, stream: { url: URL.createObjectURL(f), title: f.name, addonName: 'This device', addonId: 'local' }, alternatives: [] });
    nav('/watch');
  };
  const play = (index: number, name: string) => {
    if (!result) return;
    const stream = { infoHash: result.infoHash, fileIdx: index, title: name, addonName: 'Magnet link', addonId: 'magnet' };
    start({ meta: { id: `magnet:${result.infoHash}`, type: 'movie', name }, stream, alternatives: [] });
    nav('/watch');
  };

  return (
    <Section title="Play a magnet, .torrent or file" desc="Stream a torrent from a magnet link or .torrent file (playback starts in seconds, no full download), or play a video that's already on this device.">
      <form onSubmit={load} className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Magnet className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input value={magnet} onChange={(e) => setMagnet(e.target.value)} placeholder="magnet:?xt=urn:btih:…" className="input pl-10" />
        </div>
        <button className="btn-primary" disabled={!magnet.startsWith('magnet:') || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Load'}</button>
      </form>
      <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 p-4 text-sm font-semibold text-ink-300 transition hover:border-moto-500/60 hover:text-white ${busy ? 'pointer-events-none opacity-60' : ''}`}>
        <FolderOpen className="h-5 w-5 text-moto-400" />Choose a video or .torrent file
        <input type="file" accept="video/*,.mkv,.avi,.torrent,application/x-bittorrent" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void openFile(f); }} />
      </label>
      {err && <p className="mt-3 text-sm text-moto-400">{err}</p>}
      {result && (
        <ul className="mt-4 space-y-2">
          {result.files.filter((f) => f.isVideo).map((f) => (
            <li key={f.index}>
              <button onClick={() => play(f.index, f.name)} className="flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left hover:bg-white/10">
                <Play className="h-4 w-4 shrink-0 fill-white" /><span className="min-w-0 flex-1 truncate text-sm">{f.name}</span><span className="text-xs text-ink-400">{formatBytes(f.length)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function AccountSection() {
  const { token, user } = useAuth();
  const [sync, setSync] = useState<SyncStatus>('idle');
  const [panel, setPanel] = useState<'none' | 'password' | 'delete'>('none');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const off = onSyncStatus(setSync); return () => { off(); }; }, []);
  if (!token || !user) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      if (panel === 'password') {
        await social('/password', { method: 'POST', json: { current: a, next: b }, token });
        setMsg({ ok: true, text: 'Password changed. Other devices were signed out.' }); setPanel('none');
      } else {
        await social('/me', { method: 'DELETE', json: { password: a }, token });
        useAuth.getState().clear();
        await signOut();
      }
      setA(''); setB('');
    } catch (x) { setMsg({ ok: false, text: x instanceof SocialError ? x.message : 'Could not reach the server.' }); } finally { setBusy(false); }
  };

  return (
    <Section title="Account">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-full text-2xl" style={{ background: user.color }}>{user.avatar}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{user.displayName}</p>
          <p className="text-sm text-ink-400">@{user.username}</p>
        </div>
        <span className="inline-flex basis-full items-center gap-1.5 text-xs text-ink-400 sm:basis-auto">
          {sync === 'offline' ? <><CloudOff className="h-4 w-4 text-amber-400" />Offline, will retry</> : sync === 'saving' ? <><Loader2 className="h-4 w-4 animate-spin" />Saving…</> : <><Cloud className="h-4 w-4 text-emerald-400" />Synced to your account</>}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void signOut()} className="btn-ghost"><LogOut className="h-4 w-4" />Sign out</button>
        <button onClick={() => { setPanel(panel === 'password' ? 'none' : 'password'); setMsg(null); }} className="btn-ghost"><KeyRound className="h-4 w-4" />Change password</button>
        <button onClick={() => { setPanel(panel === 'delete' ? 'none' : 'delete'); setMsg(null); }} className="btn-ghost text-moto-300"><Trash2 className="h-4 w-4" />Delete account</button>
      </div>
      {panel !== 'none' && (
        <form onSubmit={submit} className="space-y-3 rounded-xl bg-white/[.03] p-4">
          {panel === 'delete' && <p className="text-sm text-ink-300">This permanently deletes your account, profiles, library and Friends activity. Enter your password to confirm.</p>}
          <input type="password" value={a} onChange={(e) => setA(e.target.value)} required placeholder={panel === 'password' ? 'Current password' : 'Password'} autoComplete="current-password" className="input" />
          {panel === 'password' && <input type="password" value={b} onChange={(e) => setB(e.target.value)} required minLength={8} placeholder="New password (8+ characters)" autoComplete="new-password" className="input" />}
          <button className="btn-primary" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : panel === 'password' ? 'Change password' : 'Delete my account'}</button>
        </form>
      )}
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-400' : 'text-moto-300'}`}>{msg.text}</p>}
    </Section>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {desc && <p className="mb-4 mt-0.5 text-sm text-ink-400">{desc}</p>}
      <div className="space-y-5">{children}</div>
    </section>
  );
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <div><p className="text-sm font-semibold">{label}</p>{hint && <p className="mb-2 text-xs text-ink-400">{hint}</p>}{children}</div>;
}
function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-xs text-ink-400">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${value ? 'bg-moto-600' : 'bg-white/15'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${value ? 'left-6' : 'left-1'}`} />
      </button>
    </label>
  );
}

/** Menu → Open file: play a magnet, a .torrent or a video from this device. */
export function OpenPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 pt-2 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Open</h1>
      <MagnetTool />
    </div>
  );
}
