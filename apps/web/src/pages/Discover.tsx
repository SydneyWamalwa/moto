import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { fetchCatalog } from '../lib/addons';
import type { MetaPreview } from '../lib/types';
import { PosterGrid } from '../components/Row';
import { Skeleton } from '../components/Skeleton';
import { ScrollChips } from '../components/ScrollChips';
import { countryName, flag } from '../lib/geo';

const BASE_TYPES = [{ id: 'movie', label: 'Movies' }, { id: 'series', label: 'Series' }, { id: 'tv', label: 'Channels' }];
const LABEL: Record<string, string> = { genre: 'Genre', provider: 'Platform', country: 'Country', region: 'Region' };
const optionLabel = (name: string, v: string) => (name === 'country' || name === 'region') && /^[A-Z]{2}$/.test(v) ? `${flag(v)} ${countryName(v)}` : v;

export default function Discover() {
  const { addons, loading: addonsLoading } = useLoadedAddons();
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? 'movie';
  // Anime appears once an anime addon (e.g. Anime Kitsu) is switched on
  const TYPES = addons.some((a) => a.manifest.catalogs.some((c) => c.type === 'anime')) ? [...BASE_TYPES.slice(0, 2), { id: 'anime', label: 'Anime' }, BASE_TYPES[2]] : BASE_TYPES;

  const catalogs = useMemo(() => addons.flatMap((a) => a.manifest.catalogs
    .filter((c) => c.type === type && c.type !== 'person' && c.id !== 'search' && !c.extra?.some((e) => e.isRequired && e.name === 'search'))
    .map((c) => ({ addon: a, catalog: c, key: `${a.manifest.id}|${c.id}` })))
    // "Popular" always comes first (Ember's own before other addons'), the rest keep their order
    .map((c, i) => ({ c, rank: /^popular$/i.test(c.catalog.id) || /^popular$/i.test(c.catalog.name) ? (c.addon.manifest.official ? 0 : 1) : 2, i }))
    .sort((x, y) => x.rank - y.rank || x.i - y.i).map((x) => x.c), [addons, type]);

  const selectedKey = params.get('addon') && params.get('catalog') ? `${params.get('addon')}|${params.get('catalog')}` : catalogs[0]?.key;
  const sel = catalogs.find((c) => c.key === selectedKey) ?? catalogs[0];
  const extras = (sel?.catalog.extra ?? []).filter((e) => e.options?.length);
  const extraValues: Record<string, string | undefined> = Object.fromEntries(extras.map((e) => [e.name, params.get(e.name) ?? (e.isRequired ? e.options![0] : undefined)]));
  const extraKey = JSON.stringify(extraValues);

  const [metas, setMetas] = useState<MetaPreview[]>([]);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = async (reset: boolean) => {
    if (!sel || loading) return;
    setLoading(true);
    try {
      const skip = reset ? 0 : metas.length;
      const page = await fetchCatalog(sel.addon, sel.catalog, { ...extraValues, skip: skip ? String(skip) : undefined });
      setMetas((prev) => {
        const base = reset ? [] : prev;
        const seen = new Set(base.map((m) => m.id));
        return [...base, ...page.filter((m) => !seen.has(m.id))];
      });
      setDone(page.length === 0 || !sel.catalog.extra?.some((e) => e.name === 'skip'));
    } catch {
      setDone(true);
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setMetas([]); setDone(false); void load(true); }, [sel?.key, extraKey]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !done && !loading && metas.length) void load(false); }, { rootMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  });

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) v === null ? next.delete(k) : next.set(k, v);
    setParams(next, { replace: true });
  };

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Discover</h1>
        <div className="inline-flex max-w-full overflow-x-auto rounded-full bg-white/5 p-1 [scrollbar-width:none]">
          {TYPES.map((t) => (
            <button key={t.id} onClick={() => setParams({ type: t.id }, { replace: true })}
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition ${type === t.id ? 'bg-moto-600 text-white' : 'text-ink-300 hover:text-white'}`}>{t.label}</button>
          ))}
          <Link to="/people" className="shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold text-ink-300 transition hover:text-white">People</Link>
        </div>
      </div>

      <ScrollChips className="mb-4">
        {addonsLoading && !catalogs.length && Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9 w-32 shrink-0 rounded-full" />)}
        {catalogs.map((c) => (
          <button key={c.key} onClick={() => update({ addon: c.addon.manifest.id, catalog: c.catalog.id, genre: null, provider: null, country: null, region: null })}
            className={`chip ${c.key === sel?.key ? 'chip-active' : ''}`} title={c.addon.manifest.name}>
            {c.catalog.name}
            <span className="text-[10px] text-ink-400">{c.addon.manifest.name.replace(/^Ember /, '')}</span>
          </button>
        ))}
      </ScrollChips>

      {extras.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <SlidersHorizontal className="h-4 w-4 text-ink-400" />
          {extras.map((e) => (
            <label key={e.name} className="relative">
              <span className="sr-only">{LABEL[e.name] ?? e.name}</span>
              <select value={extraValues[e.name] ?? ''} onChange={(ev) => update({ [e.name]: ev.target.value || null })}
                className="input w-auto cursor-pointer appearance-none rounded-full py-2 pr-9">
                {!e.isRequired && <option value="">All {(LABEL[e.name] ?? e.name).toLowerCase()}s</option>}
                {e.options!.map((o) => <option key={o} value={o}>{optionLabel(e.name, o)}</option>)}
              </select>
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-ink-400">▼</span>
            </label>
          ))}
        </div>
      )}

      {metas.length ? <PosterGrid metas={metas} addonId={sel?.addon.manifest.id} /> : loading || addonsLoading ? (
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
          {Array.from({ length: 18 }, (_, i) => <Skeleton key={i} className="aspect-[2/3]" />)}
        </div>
      ) : <p className="py-16 text-center text-ink-400">Nothing here yet. Try another catalog or filter.</p>}

      <div ref={sentinel} className="flex justify-center py-8">{loading && metas.length > 0 && <Loader2 className="h-6 w-6 animate-spin text-moto-500" />}</div>
    </div>
  );
}
