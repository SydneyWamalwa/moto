import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Heart, Loader2, Radio, Search, Tv } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { useAsync } from '../hooks/useAsync';
import { fetchCatalog, fetchMeta, fetchStreams, type LoadedAddon } from '../lib/addons';
import { rankStreams } from '../lib/streams';
import { countryName, flag } from '../lib/geo';
import type { MetaPreview } from '../lib/types';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { usePlayback } from '../store/playback';
import { Skeleton } from '../components/Skeleton';
import { ScrollChips } from '../components/ScrollChips';
import { EmptyState } from '../components/EmptyState';

const REGIONS = [
  { id: 'africa', label: '🌍 Africa' },
  { id: 'uk', label: '🇬🇧 United Kingdom' },
  { id: 'us', label: '🇺🇸 United States' },
  { id: 'world', label: '🌐 Global' },
];

export default function LiveTV() {
  const { addons, loading } = useLoadedAddons();
  const [params, setParams] = useSearchParams();
  const region = params.get('region') ?? 'africa';
  const country = params.get('country') ?? '';
  const genre = params.get('genre') ?? '';
  const [q, setQ] = useState('');
  const profile = useActiveProfile();

  // Any installed addon with "tv" catalogs; Ember Live first.
  const live = addons.find((a) => a.manifest.id === 'app.moto.live');
  const otherTv = addons.filter((a) => a !== live && a.manifest.catalogs.some((c) => c.type === 'tv'));
  const catalog = live?.manifest.catalogs.find((c) => c.id === region);
  const countries = catalog?.extra?.find((e) => e.name === 'country')?.options ?? [];
  const categories = catalog?.extra?.find((e) => e.name === 'genre')?.options ?? [];

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };

  const extra = { country: country || undefined, genre: (profile?.kids ? 'kids' : genre) || undefined, search: q.length > 1 ? q : undefined };
  const channels = useAsync(async () => (live && catalog ? fetchCatalog(live, catalog, extra) : []), [live?.base, region, country, genre, q, profile?.kids]);

  if (!loading && !live && !otherTv.length) {
    return <EmptyState icon={Tv} title="No live TV addon">Enable <b>Ember Live</b> on the Addons page to watch channels from across Africa, the UK and the USA.</EmptyState>;
  }

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight"><Radio className="h-7 w-7 text-moto-500" />Live TV</h1>
          <p className="mt-1 text-sm text-ink-400">Free-to-air channels from every African country, the UK, the USA and beyond.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a channel" className="input rounded-full pl-10" />
        </div>
      </div>

      {profile && profile.channels.length > 0 && (
        <section className="mb-8">
          <h2 className="h-section mb-3">Your channels</h2>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
            {profile.channels.map((c) => live && <ChannelCard key={c.id} meta={c} addon={live} />)}
          </div>
        </section>
      )}

      <ScrollChips className="mb-3">
        {REGIONS.map((r) => (
          <button key={r.id} onClick={() => set({ region: r.id, country: '' })} className={`chip ${region === r.id ? 'chip-active' : ''}`}>{r.label}</button>
        ))}
      </ScrollChips>

      {region === 'africa' && countries.length > 0 && (
        <ScrollChips className="mb-3">
          <button onClick={() => set({ country: '' })} className={`chip ${!country ? 'chip-active' : ''}`}>All countries</button>
          {[...countries].sort((a, b) => countryName(a).localeCompare(countryName(b))).map((cc) => (
            <button key={cc} onClick={() => set({ country: cc })} className={`chip ${country === cc ? 'chip-active' : ''}`}>{flag(cc)} {countryName(cc)}</button>
          ))}
        </ScrollChips>
      )}
      {region === 'world' && (
        <div className="mb-3 flex items-center gap-2">
          <input value={country} onChange={(e) => set({ country: e.target.value.toUpperCase().slice(0, 2) })} placeholder="Country code (e.g. FR)" className="input w-48 rounded-full" maxLength={2} />
          {country.length === 2 && <span className="text-sm text-ink-300">{flag(country)} {countryName(country)}</span>}
        </div>
      )}

      {!profile?.kids && categories.length > 0 && (
        <ScrollChips className="mb-6">
          <button onClick={() => set({ genre: '' })} className={`chip ${!genre ? 'chip-active' : ''}`}>All</button>
          {categories.map((c) => <button key={c} onClick={() => set({ genre: c })} className={`chip capitalize ${genre === c ? 'chip-active' : ''}`}>{c}</button>)}
        </ScrollChips>
      )}

      {channels.loading && !channels.data?.length ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
          {Array.from({ length: 24 }, (_, i) => <Skeleton key={i} className="aspect-square" />)}
        </div>
      ) : channels.error ? (
        <p className="py-12 text-center text-sm text-ink-400">Couldn’t load channels. Check that your Ember server is online in Settings.</p>
      ) : channels.data?.length ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
          {channels.data.map((m) => live && <ChannelCard key={m.id} meta={m} addon={live} />)}
        </div>
      ) : (
        <p className="py-12 text-center text-sm text-ink-400">No channels found for this filter.</p>
      )}

      {otherTv.map((a) => <OtherTvAddon key={a.manifest.id} addon={a} />)}
    </div>
  );
}

function OtherTvAddon({ addon }: { addon: LoadedAddon }) {
  const c = addon.manifest.catalogs.find((x) => x.type === 'tv' && !x.extra?.some((e) => e.isRequired))!;
  const { data } = useAsync(() => (c ? fetchCatalog(addon, c) : Promise.resolve([])), [addon.base]);
  if (!data?.length) return null;
  return (
    <section className="mt-10">
      <h2 className="h-section mb-3">{addon.manifest.name}</h2>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10">
        {data.map((m) => <ChannelCard key={m.id} meta={m} addon={addon} />)}
      </div>
    </section>
  );
}

function ChannelCard({ meta, addon }: { meta: MetaPreview; addon: LoadedAddon }) {
  const nav = useNavigate();
  const start = usePlayback((s) => s.start);
  const toggle = useProfiles((s) => s.toggleIn);
  const saved = useProfiles((s) => s.profiles.find((p) => p.id === s.activeId)?.channels.some((c) => c.id === meta.id) ?? false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [broken, setBroken] = useState(false);
  const cc = meta.country;

  // One tap to watch: fetch the stream list and start the best one right away.
  const watch = async () => {
    setBusy(true);
    try {
      const streams = rankStreams(await fetchStreams([addon], meta.type, meta.id), 'Live');
      if (!streams.length) { setFailed(true); return; }
      const full = (await fetchMeta([addon], meta.type, meta.id))?.meta ?? { ...meta };
      start({ meta: full, addonId: addon.manifest.id, stream: streams[0], alternatives: streams });
      nav('/watch');
    } finally {
      setBusy(false);
    }
  };

  const label = useMemo(() => meta.name.replace(/\s*\(.*?\)\s*/g, ' ').trim(), [meta.name]);

  return (
    <div className="group relative">
      <button onClick={() => void watch()} title={meta.name}
        className="relative flex aspect-square w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/5 bg-gradient-to-br from-ink-800 to-ink-850 p-3 transition hover:-translate-y-0.5 hover:border-moto-500/60 hover:shadow-glow">
        {meta.poster && !broken
          ? <img src={meta.poster} alt="" loading="lazy" onError={() => setBroken(true)} className="h-3/5 w-4/5 object-contain drop-shadow" />
          : <span className="font-display text-lg font-extrabold leading-tight text-ink-300">{label.slice(0, 14)}</span>}
        {busy && <span className="absolute inset-0 grid place-items-center bg-black/60"><Loader2 className="h-6 w-6 animate-spin text-moto-500" /></span>}
        {failed && <span className="absolute inset-x-0 bottom-0 bg-black/80 py-1 text-center text-[10px] text-ink-300">Offline</span>}
        {cc && <span className="absolute left-2 top-2 text-sm" title={countryName(cc)}>{flag(cc)}</span>}
      </button>
      <button onClick={() => toggle('channels', { id: meta.id, type: meta.type, name: meta.name, poster: meta.poster, posterShape: 'square', releaseInfo: meta.releaseInfo })}
        aria-label={saved ? 'Remove from your channels' : 'Save channel'}
        className={`absolute right-2 top-2 rounded-full bg-black/60 p-1.5 transition ${saved ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100'}`}>
        <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-moto-500 text-moto-500' : ''}`} />
      </button>
      <p className="mt-1.5 truncate px-0.5 text-xs font-medium text-ink-300">{label}</p>
    </div>
  );
}
