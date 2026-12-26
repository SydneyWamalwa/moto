import { useState, type FormEvent } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import { useAddons, addonKey } from '../store/addons';
import { normalizeAddonUrl, fetchManifest } from '../lib/addons';
import { serverUrl } from '../lib/server';

interface Found { url: string; name: string; description: string; logo?: string }

/**
 * Bring your own addons over from Stremio: paste several links at once, or sign in to Stremio and
 * pick from the addons on your account. Nothing is installed until you choose.
 */
export function ImportStremio({ onDone }: { onDone: () => void }) {
  const { installed, install } = useAddons();
  const [mode, setMode] = useState<'links' | 'account'>('links');
  const [links, setLinks] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const have = new Set(installed.map(addonKey));

  const show = (list: Found[]) => {
    const unique = [...new Map(list.map((a) => [a.url, a])).values()];
    setFound(unique);
    setPicked(new Set(unique.filter((a) => !have.has(a.url)).map((a) => a.url)));
  };

  const fromLinks = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const urls = [...new Set(links.split(/[\s,]+/).map((l) => l.trim()).filter((l) => /manifest\.json|^stremio:\/\//i.test(l)))];
    const results = await Promise.all(urls.map(async (raw) => {
      try { const url = normalizeAddonUrl(raw); const m = await fetchManifest(url); return { url, name: m.name, description: m.description ?? '', logo: m.logo }; } catch { return null; }
    }));
    const ok = results.filter(Boolean) as Found[];
    if (!urls.length) setErr('Paste links that end in manifest.json, one per line.');
    else if (ok.length < urls.length) setErr(`${urls.length - ok.length} link${urls.length - ok.length > 1 ? 's' : ''} couldn’t be loaded and ${urls.length - ok.length > 1 ? 'were' : 'was'} skipped.`);
    show(ok); setBusy(false);
  };

  const fromAccount = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await fetch(`${serverUrl()}/api/stremio/addons`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? 'Couldn’t reach Stremio.');
      setPassword('');
      show((data.addons as Found[]).map((a) => ({ ...a, url: normalizeAddonUrl(a.url) })));
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  const doImport = () => {
    for (const a of found ?? []) if (picked.has(a.url)) install(a.url, true);
    onDone();
  };

  return (
    <div className="card mb-8 p-5 animate-fadeUp">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Import from Stremio</h2>
          <p className="text-sm text-ink-400">Bring over the addons you already use. You choose which ones, and can switch any of them off later.</p>
        </div>
        <button onClick={onDone} className="btn-icon h-9 w-9 shrink-0" aria-label="Close"><X className="h-4 w-4" /></button>
      </div>

      {!found && (<>
        <div className="mb-4 inline-flex rounded-full bg-white/5 p-1">
          {(['links', 'account'] as const).map((m) => (
            <button key={m} onClick={() => { setMode(m); setErr(''); }} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${mode === m ? 'bg-moto-600 text-white' : 'text-ink-300'}`}>{m === 'links' ? 'Paste links' : 'Stremio account'}</button>
          ))}
        </div>
        {mode === 'links' ? (
          <form onSubmit={fromLinks} className="space-y-3">
            <textarea value={links} onChange={(e) => setLinks(e.target.value)} rows={4} placeholder={'https://…/manifest.json\nhttps://…/manifest.json'} className="input min-h-[7rem] font-mono text-xs" />
            <p className="text-xs text-ink-400">In Stremio, open each addon and use <b>Share addon</b> (or copy its install link), then paste them here, one per line.</p>
            <button className="btn-primary" disabled={busy || !links.trim()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Find addons'}</button>
          </form>
        ) : (
          <form onSubmit={fromAccount} className="space-y-3">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="Stremio email" autoComplete="off" className="input" />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required placeholder="Stremio password" autoComplete="off" className="input" />
            <p className="text-xs text-ink-400">Ember signs in once to read your addon list, then signs out. Your Stremio password isn’t saved.</p>
            <button className="btn-primary" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Get my addons'}</button>
          </form>
        )}
      </>)}

      {err && <p className="mt-3 text-sm text-moto-300">{err}</p>}

      {found && (
        <div className="space-y-3">
          {found.length === 0 ? <p className="text-sm text-ink-400">No addons found.</p> : (
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {found.map((a) => {
                const already = have.has(a.url);
                return (
                  <li key={a.url}>
                    <label className={`flex items-center gap-3 rounded-xl bg-white/[.04] p-3 ${already ? 'opacity-60' : 'cursor-pointer hover:bg-white/[.07]'}`}>
                      <input type="checkbox" disabled={already} checked={already || picked.has(a.url)} className="h-4 w-4 accent-moto-600"
                        onChange={() => setPicked((p) => { const n = new Set(p); n.has(a.url) ? n.delete(a.url) : n.add(a.url); return n; })} />
                      {a.logo ? <img src={a.logo} alt="" className="h-9 w-9 rounded-lg object-contain" /> : <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/10 text-sm font-bold">{a.name[0]}</span>}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{a.name}{already && <span className="ml-2 text-xs font-normal text-ink-400">already added</span>}</span>
                        <span className="block truncate text-xs text-ink-400">{a.description}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-amber-300/90">Community addons are made by third parties. Only add ones you trust, and make sure what they provide is legal where you live.</p>
          <div className="flex gap-2">
            <button onClick={doImport} className="btn-primary" disabled={!picked.size}><Download className="h-4 w-4" />Add {picked.size || ''} addon{picked.size === 1 ? '' : 's'}</button>
            <button onClick={() => { setFound(null); setErr(''); }} className="btn-ghost">Back</button>
          </div>
        </div>
      )}
    </div>
  );
}
