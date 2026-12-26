import { useState, type FormEvent } from 'react';
import { BadgeCheck, ChevronDown, ChevronUp, Copy, Link2, Loader2, Plus, Puzzle, Trash2, Users, Download } from 'lucide-react';
import { useAddons, addonKey } from '../store/addons';
import { useAsync } from '../hooks/useAsync';
import { fetchManifest, normalizeAddonUrl, transportUrl } from '../lib/addons';
import { COMMUNITY_ADDONS } from '../lib/community';
import { ImportStremio } from '../components/ImportStremio';
import type { Manifest } from '../lib/types';

export default function Addons() {
  const { installed, install, uninstall, toggle, move } = useAddons();
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<{ url: string; manifest: Manifest } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'installed' | 'community'>('installed');
  const [importing, setImporting] = useState(false);

  const lookup = async (e?: FormEvent, raw = url) => {
    e?.preventDefault();
    setError(''); setPreview(null); setBusy(true);
    try {
      const u = normalizeAddonUrl(raw);
      setPreview({ url: u, manifest: await fetchManifest(u) });
    } catch {
      setError('Couldn’t load that addon. Check the URL ends in manifest.json and the addon is online.');
    } finally {
      setBusy(false);
    }
  };

  const installedKeys = new Set(installed.map(addonKey));

  return (
    <div className="mx-auto max-w-5xl px-4 pt-2 sm:px-6 lg:px-8">
      <h1 className="mb-2 font-display text-3xl font-extrabold tracking-tight">Addons</h1>
      <p className="mb-6 max-w-2xl text-sm text-ink-400">
        Addons add catalogs, metadata, streams, live channels and subtitles. Ember speaks the open Stremio addon protocol, so thousands of community addons work out of the box —
        and you can build your own with <code className="rounded bg-white/10 px-1">@moto/addon-sdk</code>.
      </p>

      <form onSubmit={lookup} className="card mb-8 flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste an addon URL (https://…/manifest.json or stremio://…)" className="input pl-10" />
        </div>
        <button className="btn-primary" disabled={!url.trim() || busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add addon</button>
      </form>
      {error && <p className="-mt-6 mb-6 text-sm text-moto-400">{error}</p>}
      {importing ? <ImportStremio onDone={() => { setImporting(false); setTab('installed'); }} /> : (
        <button onClick={() => setImporting(true)} className="btn-ghost -mt-4 mb-8"><Download className="h-4 w-4" />Import from Stremio</button>
      )}
      {preview && (
        <div className="card mb-8 border-moto-500/40 p-5 animate-fadeUp">
          <AddonHeader manifest={preview.manifest} />
          <p className="mt-3 text-xs text-amber-300/90">Community addons are made by third parties. Only install addons you trust, and make sure the content they provide is legal where you live.</p>
          <div className="mt-4 flex gap-3">
            <button className="btn-primary" disabled={installedKeys.has(preview.url)} onClick={() => { install(preview.url); setPreview(null); setUrl(''); setTab('installed'); }}>
              {installedKeys.has(preview.url) ? 'Installed' : 'Install'}
            </button>
            <button className="btn-ghost" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="mb-5 inline-flex rounded-full bg-white/5 p-1">
        {(['installed', 'community'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition ${tab === t ? 'bg-moto-600' : 'text-ink-300 hover:text-white'}`}>
            {t === 'installed' ? `Installed (${installed.length})` : 'Community'}
          </button>
        ))}
      </div>

      {tab === 'installed' ? (
        <ul className="space-y-3">
          {installed.map((a, i) => (
            <InstalledRow key={addonKey(a)} url={transportUrl(a)} enabled={a.enabled} official={Boolean(a.official)}
              onToggle={() => toggle(addonKey(a))} onRemove={() => uninstall(addonKey(a))}
              onUp={i > 0 ? () => move(addonKey(a), -1) : undefined} onDown={i < installed.length - 1 ? () => move(addonKey(a), 1) : undefined} />
          ))}
        </ul>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {COMMUNITY_ADDONS.map((c) => (
            <div key={c.url} className="card flex flex-col p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 font-semibold"><Users className="h-4 w-4 text-ink-400" />{c.name}</p>
                  <p className="mt-1 text-sm text-ink-400">{c.description}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">{c.tags.map((t) => <span key={t} className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-ink-300">{t}</span>)}</div>
              <div className="mt-4 flex gap-2">
                <button disabled={installedKeys.has(c.url)} onClick={() => install(c.url)} className="btn-primary py-2">{installedKeys.has(c.url) ? 'Installed' : 'Install'}</button>
                <button onClick={() => { setUrl(c.url); void lookup(undefined, c.url); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="btn-ghost py-2">Details</button>
              </div>
            </div>
          ))}
          <div className="card flex flex-col justify-center border-dashed p-4 text-sm text-ink-400">
            <p className="font-semibold text-white">Publish your own addon</p>
            <p className="mt-1">Build one with the SDK in <code>packages/addon-sdk</code>, host it anywhere, then open a pull request adding it to <code>docs/community-addons.json</code>.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function AddonHeader({ manifest }: { manifest: Manifest }) {
  return (
    <div className="flex items-start gap-4">
      <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/5">
        {manifest.logo ? <img src={manifest.logo} alt="" className="h-full w-full object-contain" /> : <Puzzle className="h-6 w-6 text-moto-500" />}
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold">
          {manifest.name}
          {manifest.official && <span className="inline-flex items-center gap-1 rounded-full bg-moto-600/20 px-2 py-0.5 text-[11px] font-bold text-moto-300"><BadgeCheck className="h-3 w-3" />Official</span>}
          <span className="text-xs font-normal text-ink-400">v{manifest.version}</span>
        </p>
        <p className="mt-0.5 line-clamp-2 text-sm text-ink-400">{manifest.description}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {manifest.types.map((t) => <span key={t} className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] capitalize text-ink-300">{t}</span>)}
          {manifest.resources.map((r) => { const n = typeof r === 'string' ? r : r.name; return <span key={n} className="rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-ink-400">{n}</span>; })}
        </div>
      </div>
    </div>
  );
}

function InstalledRow({ url, enabled, official, onToggle, onRemove, onUp, onDown }: { url: string; enabled: boolean; official: boolean; onToggle: () => void; onRemove: () => void; onUp?: () => void; onDown?: () => void }) {
  const { data: manifest, error, loading } = useAsync(() => fetchManifest(url), [url]);
  return (
    <li className={`card flex flex-col gap-4 p-4 sm:flex-row sm:items-center ${enabled ? '' : 'opacity-60'}`}>
      <div className="min-w-0 flex-1">
        {manifest ? <AddonHeader manifest={manifest} /> : <p className="truncate text-sm text-ink-400">{loading ? 'Loading…' : error ? `Offline · ${url}` : url}</p>}
      </div>
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <button disabled={!onUp} onClick={onUp} className="rounded p-0.5 text-ink-400 hover:text-white disabled:opacity-20" aria-label="Move up"><ChevronUp className="h-4 w-4" /></button>
          <button disabled={!onDown} onClick={onDown} className="rounded p-0.5 text-ink-400 hover:text-white disabled:opacity-20" aria-label="Move down"><ChevronDown className="h-4 w-4" /></button>
        </div>
        <button onClick={() => void navigator.clipboard.writeText(url)} className="btn-icon h-9 w-9" title="Copy addon URL"><Copy className="h-4 w-4" /></button>
        <button onClick={onToggle} role="switch" aria-checked={enabled} aria-label="Enabled"
          className={`relative h-7 w-12 rounded-full transition ${enabled ? 'bg-moto-600' : 'bg-white/15'}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${enabled ? 'left-6' : 'left-1'}`} />
        </button>
        {!official && <button onClick={onRemove} className="btn-icon h-9 w-9 hover:bg-moto-600" title="Uninstall"><Trash2 className="h-4 w-4" /></button>}
      </div>
    </li>
  );
}
