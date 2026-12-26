import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, Search, UserRound, Users } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { fetchCatalog } from '../lib/addons';
import { browseCatalog, peopleAddons, searchCatalog } from '../lib/people';
import type { MetaPreview } from '../lib/types';
import { Skeleton } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';

export function PersonCard({ p }: { p: MetaPreview }) {
  const [broken, setBroken] = useState(false);
  return (
    <Link to={`/person/${encodeURIComponent(p.id)}`} className="group block text-center">
      <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-full bg-ink-800 ring-2 ring-white/5 transition group-hover:ring-moto-500 group-hover:shadow-glow">
        {p.poster && !broken
          ? <img src={p.poster} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          : <span className="grid h-full place-items-center"><UserRound className="h-1/3 w-1/3 text-ink-400" /></span>}
      </div>
      <p className="mt-2 truncate text-sm font-semibold group-hover:text-moto-400">{p.name}</p>
      {p.description && <p className="line-clamp-2 text-xs text-ink-400">{p.description.replace(/^Known for /, '')}</p>}
    </Link>
  );
}

export default function People() {
  const { addons, loading: addonsLoading } = useLoadedAddons();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = params.get('q') ?? '';
  const provider = peopleAddons(addons)[0];

  const [people, setPeople] = useState<MetaPreview[]>([]);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = async (reset: boolean) => {
    const c = provider && (query ? searchCatalog(provider) : browseCatalog(provider));
    if (!provider || !c || loading) return;
    setLoading(true);
    try {
      const skip = reset ? 0 : people.length;
      const page = await fetchCatalog(provider, c, { search: query || undefined, skip: skip ? String(skip) : undefined });
      setPeople((prev) => { const base = reset ? [] : prev; const seen = new Set(base.map((p) => p.id)); return [...base, ...page.filter((p) => !seen.has(p.id))]; });
      setDone(page.length === 0);
    } catch { setDone(true); } finally { setLoading(false); }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setPeople([]); setDone(false); void load(true); }, [provider?.base, query]);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !done && !loading && people.length) void load(false); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  });
  // Search as you type (debounced)
  useEffect(() => {
    const t = setTimeout(() => { if (q !== query) setParams(q ? { q } : {}, { replace: true }); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  if (!addonsLoading && !provider) {
    return (
      <EmptyState icon={Users} title="People need Ember Discover">
        Browsing actors and actresses uses the Ember Discover addon. Enable it on the Addons page and set a TMDB key on your Ember server.
      </EmptyState>
    );
  }

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight"><Users className="h-7 w-7 text-moto-500" />People</h1>
          <p className="mt-1 text-sm text-ink-400">Find actors, actresses and directors, then watch their movies and shows.</p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search e.g. Lupita Nyong’o" className="input rounded-full pl-10" aria-label="Search people" />
        </div>
      </div>
      <h2 className="h-section mb-4">{query ? `Results for “${query}”` : 'Popular right now'}</h2>
      {people.length ? (
        <div className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
          {people.map((p) => <PersonCard key={p.id} p={p} />)}
        </div>
      ) : loading || addonsLoading ? (
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
          {Array.from({ length: 16 }, (_, i) => <Skeleton key={i} className="aspect-square !rounded-full" />)}
        </div>
      ) : <p className="py-16 text-center text-ink-400">No one found. Check the spelling and try again.</p>}
      <div ref={sentinel} className="flex justify-center py-8">{loading && people.length > 0 && <Loader2 className="h-6 w-6 animate-spin text-moto-500" />}</div>
    </div>
  );
}
